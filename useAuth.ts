import { useEffect, useState } from 'react'
import { supabase } from '@/integrations/supabase/client'

export function useAuth() {
  const [loading, setLoading] = useState(true)
  const [session, setSession] = useState<Awaited<ReturnType<typeof supabase.auth.getSession>>['data']['session']>(null)
  const [orgId, setOrgId] = useState<string | null>(null)
  const [profileLoading, setProfileLoading] = useState(false)

  // Handle auth state changes
  useEffect(() => {
    // Get initial session
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setLoading(false)
    })

    // Listen for auth changes
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session)
      if (!session) {
        setOrgId(null) // Clear orgId when logged out
      }
    })

    return () => subscription.unsubscribe()
  }, [])

  // Handle profile setup when session changes
  useEffect(() => {
    if (!session?.user) {
      setOrgId(null)
      return
    }

    const setupProfile = async () => {
      setProfileLoading(true)
      
      try {
        // Try to get existing profile with org_id
        const { data: profile, error: profileError } = await supabase
          .from('profiles')
          .select('org_id, full_name')
          .eq('id', session.user.id)
          .maybeSingle()

        if (profileError) {
          console.error('Profile fetch error:', profileError)
          setProfileLoading(false)
          return
        }

        if (profile) {
          // Profile exists, get org_id if available
          setOrgId(profile.org_id)
        } else {
          // Profile doesn't exist, use upsert to handle race conditions
          const { data: upsertedProfile, error: upsertError } = await supabase
            .from('profiles')
            .upsert(
              {
                id: session.user.id,
                full_name: session.user.user_metadata?.full_name || 'User'
                // Don't set org_id - let admin assign it later or handle elsewhere
              },
              {
                onConflict: 'id',
                ignoreDuplicates: false
              }
            )
            .select('org_id')
            .single()

          if (upsertError) {
            console.error('Profile upsert error:', upsertError)
            
            // If upsert fails, try to fetch the existing profile again
            const { data: existingProfile, error: fetchError } = await supabase
              .from('profiles')
              .select('org_id')
              .eq('id', session.user.id)
              .single()
            
            if (fetchError) {
              console.error('Failed to fetch existing profile:', fetchError)
            } else {
              setOrgId(existingProfile.org_id)
            }
          } else {
            console.log('Profile upserted successfully.')
            setOrgId(upsertedProfile?.org_id || null)
          }
        }
      } catch (error) {
        console.error('Profile setup error:', error)
      } finally {
        setProfileLoading(false)
      }
    }

    setupProfile()
  }, [session?.user?.id])

  return { 
    loading: loading || profileLoading, 
    session, 
    orgId,
    isAuthenticated: !!session,
    user: session?.user || null,
  }
}