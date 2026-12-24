import { notFound } from "next/navigation"
import type { Metadata } from "next"
import { getPublicProfileById } from "@/lib/user-profile"
import { getUserRatings } from "@/lib/ratings"
import { ProfileHeader } from "@/components/profile-header"
import { ProfileStats } from "@/components/profile-stats"

interface PublicProfilePageProps {
  params: Promise<{ id: string }>
}

export const metadata: Metadata = {
  title: "Perfil",
  robots: { index: false },
}

export default async function PublicProfilePage({ params }: PublicProfilePageProps) {
  const { id } = await params
  const result = await getPublicProfileById(id)

  if (!result) {
    notFound()
  }

  const ratings = await getUserRatings(result.ratingsKey)

  return (
    <div className="container mx-auto px-4 py-8 max-w-4xl">
      <div className="space-y-8">
        <ProfileHeader profile={result.profile} isPublic />
        <ProfileStats profile={result.profile} ratings={ratings} />
      </div>
    </div>
  )
}
