"use server"

import { createSupabaseServerClient } from "@/lib/supabase/server"
import { createServiceClient } from "@/lib/whatsapp-verification"
import { revalidatePath } from "next/cache"

const PUBLIC_USER_COLUMNS =
  "id, email, created_at, updated_at, full_name, first_name, last_name, bio, profile_image_url, city, user_type, skills, rating, total_services, verified_at, is_client, is_professional, phone_verified, professional_verified_at, free_interests_remaining, total_interests_sent"

export interface UserProfile {
  id: string
  email: string
  firstName?: string
  lastName?: string
  fullName?: string // Computed from firstName + lastName
  photoUrl?: string
  phone?: string
  professionalPhone?: string
  phoneVerified: boolean
  phoneValidated?: boolean
  bio?: string
  profileImageUrl?: string
  city?: string
  isClient: boolean
  isProfessional: boolean
  skills?: string[]
  rating: number
  servicesExecuted: number
  requestsCompleted: number
  /** Jobs the professional dropped after being chosen by the requester. */
  professionalCancellations: number
  /** Distinct requests where the professional was chosen (including the ones later cancelled). */
  timesChosen: number
  totalServices: number
  verifiedAt?: string
  createdAt: string
  updatedAt?: string
  freeInterestsRemaining: number
}

const ACCEPTED_PROPOSAL_STATUSES = ["accepted_by_requester", "accepted_by_professional"]

type ServiceCounts = Pick<
  UserProfile,
  "servicesExecuted" | "requestsCompleted" | "professionalCancellations" | "timesChosen"
>

// Visitors can't read other users' finished needs under RLS, so only the aggregate counts are computed with the service role.
// A cancellation is a professional dropping a job after being chosen (cancelService / declining after the visit),
// both of which stamp cancelled_at. Withdrawing from an open request leaves cancelled_at empty and isn't counted.
async function countCompletedServices(email: string): Promise<ServiceCounts> {
  const service = createServiceClient()

  const [{ data: acceptedProposals }, { data: cancelledProposals }, { count: requestsCompleted }] = await Promise.all([
    service
      .from("need_proposals")
      .select("need_id")
      .ilike("professional_email", email)
      .in("status", ACCEPTED_PROPOSAL_STATUSES),
    service
      .from("need_proposals")
      .select("need_id")
      .ilike("professional_email", email)
      .eq("status", "declined_by_professional")
      .not("cancelled_at", "is", null),
    service
      .from("needs")
      .select("id", { count: "exact", head: true })
      .ilike("requester_email", email)
      .eq("status", "concluido"),
  ])

  const needIds = [...new Set((acceptedProposals ?? []).map((p) => p.need_id))]
  const cancelledNeedIds = new Set((cancelledProposals ?? []).map((p) => p.need_id))
  const timesChosen = new Set([...needIds, ...cancelledNeedIds]).size
  let servicesExecuted = 0
  if (needIds.length > 0) {
    const { count } = await service
      .from("needs")
      .select("id", { count: "exact", head: true })
      .in("id", needIds)
      .eq("status", "concluido")
    servicesExecuted = count ?? 0
  }

  return {
    servicesExecuted,
    requestsCompleted: requestsCompleted ?? 0,
    professionalCancellations: cancelledNeedIds.size,
    timesChosen,
  }
}

export async function getUserProfile(email: string): Promise<UserProfile | null> {
  const supabase = await createSupabaseServerClient()

  const {
    data: { user: sessionUser },
  } = await supabase.auth.getUser()
  const isOwner = !!sessionUser?.email && sessionUser.email.toLowerCase() === email.toLowerCase()

  // Only the profile owner may read private columns (phone); everyone else gets the public column set.
  const { data, error } = isOwner
    ? await createServiceClient()
        .from("users")
        .select(`${PUBLIC_USER_COLUMNS}, phone`)
        .eq("email", sessionUser.email)
        .single()
    : await supabase.from("users").select(PUBLIC_USER_COLUMNS).eq("email", email).single()

  if (error || !data) {
    console.error("Error fetching user profile:", error)
    return null
  }

  const { servicesExecuted, requestsCompleted, professionalCancellations, timesChosen } =
    await countCompletedServices(data.email)

  const firstName = data.first_name || ""
  const lastName = data.last_name || ""
  const fullName = `${firstName} ${lastName}`.trim() || data.full_name || ""

  return {
    id: data.id,
    email: data.email,
    firstName,
    lastName,
    fullName,
    photoUrl: data.profile_image_url,
    phone: "phone" in data ? (data.phone as string | undefined) : undefined,
    phoneVerified: data.phone_verified || false,
    bio: data.bio,
    profileImageUrl: data.profile_image_url,
    city: data.city,
    isClient: data.is_client ?? true,
    isProfessional: data.is_professional ?? false,
    skills: data.skills || [],
    rating: data.rating || 0,
    servicesExecuted,
    requestsCompleted,
    professionalCancellations,
    timesChosen,
    totalServices: servicesExecuted + requestsCompleted,
    verifiedAt: data.verified_at,
    createdAt: data.created_at,
    updatedAt: data.updated_at,
    freeInterestsRemaining: data.free_interests_remaining ?? 0,
  }
}

export async function getUserProfiles(emails: string[]): Promise<Record<string, UserProfile>> {
  if (emails.length === 0) return {}

  const supabase = await createSupabaseServerClient()

  const { data, error } = await supabase.from("users").select(PUBLIC_USER_COLUMNS).in("email", emails)

  if (error || !data) {
    console.error("Error fetching user profiles:", error)
    return {}
  }

  const profiles: Record<string, UserProfile> = {}

  for (const user of data) {
    const firstName = user.first_name || ""
    const lastName = user.last_name || ""
    const fullName = `${firstName} ${lastName}`.trim() || user.full_name || ""

    profiles[user.email] = {
      id: user.id,
      email: user.email,
      firstName,
      lastName,
      fullName,
      photoUrl: user.profile_image_url,
      phone: undefined,
      phoneVerified: user.phone_verified || false,
      bio: user.bio,
      profileImageUrl: user.profile_image_url,
      city: user.city,
      isClient: user.is_client ?? true,
      isProfessional: user.is_professional ?? false,
      skills: user.skills || [],
      rating: user.rating || 0,
      servicesExecuted: 0,
      requestsCompleted: 0,
      professionalCancellations: 0,
      timesChosen: 0,
      totalServices: 0,
      verifiedAt: user.verified_at,
      createdAt: user.created_at,
      updatedAt: user.updated_at,
      freeInterestsRemaining: user.free_interests_remaining ?? 0,
    }
  }

  return profiles
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * Public profile looked up by the user's UUID. The e-mail is used only on the server
 * (for counters and ratings) and is never returned, so it can't leak into the page or URL.
 */
export async function getPublicProfileById(
  id: string,
): Promise<{ profile: Omit<UserProfile, "email" | "phone"> & { email: "" }; ratingsKey: string } | null> {
  if (!UUID_PATTERN.test(id)) return null

  const { data, error } = await createServiceClient()
    .from("users")
    .select(PUBLIC_USER_COLUMNS)
    .eq("id", id)
    .maybeSingle()

  if (error || !data) return null

  const { servicesExecuted, requestsCompleted, professionalCancellations, timesChosen } =
    await countCompletedServices(data.email)
  const firstName = data.first_name || ""
  const lastName = data.last_name || ""

  return {
    ratingsKey: data.email,
    profile: {
      id: data.id,
      email: "",
      firstName,
      lastName,
      fullName: `${firstName} ${lastName}`.trim() || data.full_name || "",
      photoUrl: data.profile_image_url,
      phoneVerified: data.phone_verified || false,
      bio: data.bio,
      profileImageUrl: data.profile_image_url,
      city: data.city,
      isClient: data.is_client ?? true,
      isProfessional: data.is_professional ?? false,
      skills: data.skills || [],
      rating: data.rating || 0,
      servicesExecuted,
      requestsCompleted,
      professionalCancellations,
      timesChosen,
      totalServices: servicesExecuted + requestsCompleted,
      verifiedAt: data.verified_at,
      createdAt: data.created_at,
      updatedAt: data.updated_at,
      freeInterestsRemaining: 0,
    },
  }
}

export async function updateUserProfile(
  prevState: { success: boolean; message: string } | null,
  formData: FormData,
): Promise<{ success: boolean; message: string }> {
  try {
    const supabase = await createSupabaseServerClient()
    
    // Obter o usuário autenticado do Supabase
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    
    if (authError || !user?.email) {
      return { success: false, message: "Você precisa estar autenticado" }
    }

    const firstName = formData.get("firstName") as string
    const lastName = formData.get("lastName") as string
    const bio = formData.get("bio") as string
    const city = formData.get("city") as string
    const isClient = formData.get("isClient") === "true"
    const isProfessional = formData.get("isProfessional") === "true"
    const skillsString = formData.get("skills") as string
    const skills = skillsString
      ? skillsString
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
      : []

    const fullName = `${firstName || ""} ${lastName || ""}`.trim()

    // NÃO incluir phone ou phone_verified aqui
    // Telefone será validado e salvo apenas pelo endpoint /api/phone/verify
    const updateData = {
      first_name: firstName || null,
      last_name: lastName || null,
      full_name: fullName || null,
      bio: bio || null,
      city: city || null,
      is_client: isClient,
      is_professional: isProfessional,
      skills: skills.length > 0 ? skills : null,
      updated_at: new Date().toISOString(),
    }

    const { data, error } = await supabase.from("users").update(updateData).eq("email", user.email).select("id")

    if (error) {
      console.error("[v0] Erro ao atualizar perfil - Erro do DB:", error)
      return { success: false, message: `Erro ao atualizar perfil: ${error.message}` }
    }

    revalidatePath("/profile")
    revalidatePath("/profile/[id]", "page")

    return { success: true, message: "Perfil atualizado com sucesso!" }
  } catch (error) {
    console.error("[v0] Erro inesperado ao atualizar perfil:", error)
    return { success: false, message: `Erro inesperado: ${error instanceof Error ? error.message : "desconhecido"}` }
  }
}

export async function uploadProfileImage(
  prevState: { success: boolean; message: string; imageUrl?: string } | null,
  formData: FormData,
): Promise<{ success: boolean; message: string; imageUrl?: string }> {
  try {
    const supabase = await createSupabaseServerClient()
    
    // Obter o usuário autenticado do Supabase
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    
    if (authError || !user?.email) {
      console.error("[v0] Auth error:", authError)
      return { success: false, message: "Você precisa estar autenticado" }
    }

    const file = formData.get("file") as File
    if (!file) {
      return { success: false, message: "Nenhum arquivo selecionado" }
    }

    if (!file.type.startsWith("image/")) {
      return { success: false, message: "O arquivo deve ser uma imagem" }
    }

    if (file.size > 10 * 1024 * 1024) {
      return { success: false, message: "A imagem deve ter no máximo 10MB" }
    }


    const fileExt = file.name.split(".").pop()
    const fileName = `${user.email}-${Date.now()}.${fileExt}`
    const filePath = `profile-images/${fileName}`


    const { error: uploadError, data: uploadData } = await supabase.storage.from("avatars").upload(filePath, file, {
      cacheControl: "3600",
      upsert: false,
    })

    if (uploadError) {
      console.error("[v0] Error uploading image:", uploadError)
      return { success: false, message: `Erro ao fazer upload: ${uploadError.message}` }
    }


    const { data: urlData } = supabase.storage.from("avatars").getPublicUrl(filePath)

    const imageUrl = urlData.publicUrl


    const { error: updateError } = await supabase
      .from("users")
      .update({ profile_image_url: imageUrl, updated_at: new Date().toISOString() })
      .eq("email", user.email)

    if (updateError) {
      console.error("[v0] Error updating profile image URL:", updateError)
      return { success: false, message: `Erro ao atualizar foto: ${updateError.message}` }
    }


    revalidatePath("/profile")
    revalidatePath("/profile/[id]", "page")

    return {
      success: true,
      message: "Foto de perfil atualizada com sucesso!",
      imageUrl,
    }
  } catch (error) {
    console.error("[v0] Unexpected error uploading image:", error)
    return { success: false, message: `Erro inesperado: ${error instanceof Error ? error.message : "Desconhecido"}` }
  }
}
