import { NextResponse } from "next/server"
import { createSupabaseServerClient } from "@/lib/supabase/server"
import { getInterestStatement } from "@/lib/simultaneous-interests"

export const dynamic = "force-dynamic"

// The email comes from the session, never from the query string.
export async function GET() {
  const supabase = await createSupabaseServerClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user?.email) {
    return NextResponse.json({ error: "Não autenticado" }, { status: 401 })
  }

  try {
    const entries = await getInterestStatement(user.email)
    return NextResponse.json({ entries })
  } catch (error) {
    console.error("[interests/statement] Failed to load statement:", error)
    return NextResponse.json({ error: "Não foi possível carregar o extrato." }, { status: 500 })
  }
}
