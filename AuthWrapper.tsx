import { ReactNode, useEffect, useState } from 'react'
import { useAuth } from '@/hooks/useAuth'
import { Navigate } from 'react-router-dom'
import { supabase } from '@/integrations/supabase/client'

interface AuthWrapperProps {
  children: ReactNode
  requireAuth?: boolean
  requireOrg?: boolean // Make org requirement optional
}

export function AuthWrapper({ children, requireAuth = true, requireOrg = false }: AuthWrapperProps) {
  const { loading, session, orgId } = useAuth()
  const [orgLoading, setOrgLoading] = useState(false)
  const [availableOrgs, setAvailableOrgs] = useState<any[]>([])

  // Check for available organizations when user is authenticated but has no orgId
  useEffect(() => {
    if (session && !orgId && requireOrg && !loading) {
      checkAvailableOrganizations()
    }
  }, [session, orgId, requireOrg, loading])

  const checkAvailableOrganizations = async () => {
    if (!session) return
    
    setOrgLoading(true)
    try {
      // Check if there are any organizations available
      const { data: orgs, error } = await supabase
        .from('organizations')
        .select('id, name')
        .limit(5)

      if (error) {
        console.error('Error fetching organizations:', error)
        return
      }

      setAvailableOrgs(orgs || [])
    } catch (error) {
      console.error('Error checking organizations:', error)
    } finally {
      setOrgLoading(false)
    }
  }

  const assignToOrganization = async (organizationId: string) => {
    if (!session) return
    
    setOrgLoading(true)
    try {
      // Try to update profile with org_id using upsert
      const { error: upsertError } = await supabase
        .from('profiles')
        .upsert(
          {
            id: session.user.id,
            org_id: organizationId,
            full_name: session.user.user_metadata?.full_name || 'User'
          },
          { onConflict: 'id' }
        )

      if (upsertError) {
        console.error('Failed to assign organization:', upsertError)
        // Try RPC function as fallback
        const { error: rpcError } = await supabase
          .rpc('assign_user_to_organization', {
            user_id: session.user.id,
            organization_id: organizationId
          })
        
        if (rpcError) {
          console.error('RPC assignment also failed:', rpcError)
          throw new Error('Failed to assign organization')
        }
      }

      // Refresh the page to reload the auth state
      window.location.reload()
    } catch (error) {
      console.error('Error assigning organization:', error)
      alert('Failed to assign organization. Please try again or contact support.')
    } finally {
      setOrgLoading(false)
    }
  }

  // Show loading spinner while authentication is being resolved
  if (loading || orgLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="text-center">
          <div className="w-8 h-8 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
          <h2 className="text-lg font-medium text-gray-900">Loading...</h2>
          <p className="text-gray-600 mt-1">
            {orgLoading ? 'Setting up organization...' : 'Setting up your account'}
          </p>
        </div>
      </div>
    )
  }

  // If auth is required but user is not authenticated, redirect to login
  if (requireAuth && !session) {
    return <Navigate to="/login" replace />
  }

  // If organization is required but user has no organization
  if (requireOrg && session && !orgId) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="text-center max-w-md mx-auto p-6">
          <div className="w-16 h-16 bg-yellow-100 rounded-full flex items-center justify-center mx-auto mb-4">
            <span className="text-yellow-600 text-2xl">🏢</span>
          </div>
          <h2 className="text-xl font-semibold text-gray-900 mb-2">Organization Setup</h2>
          
          {availableOrgs.length > 0 ? (
            <>
              <p className="text-gray-600 mb-6">
                Please select an organization to continue:
              </p>
              <div className="space-y-2 mb-6">
                {availableOrgs.map((org) => (
                  <button
                    key={org.id}
                    onClick={() => assignToOrganization(org.id)}
                    className="w-full px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 transition-colors"
                    disabled={orgLoading}
                  >
                    Join {org.name}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <>
              <p className="text-gray-600 mb-6">
                No organization found. Please contact your administrator to be assigned to an organization.
              </p>
            </>
          )}
          
          <div className="space-x-4">
            <button
              onClick={() => window.location.reload()}
              className="px-4 py-2 border border-gray-300 rounded-md hover:bg-gray-50 transition-colors"
              disabled={orgLoading}
            >
              Refresh Page
            </button>
            <button
              onClick={async () => {
                await supabase.auth.signOut()
                window.location.href = '/login'
              }}
              className="px-4 py-2 border border-red-300 text-red-600 rounded-md hover:bg-red-50 transition-colors"
              disabled={orgLoading}
            >
              Sign Out
            </button>
          </div>
        </div>
      </div>
    )
  }

  return <>{children}</>
}