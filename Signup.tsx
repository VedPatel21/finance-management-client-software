import { useState } from 'react'
import { supabase } from '@/integrations/supabase/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useToast } from '@/hooks/use-toast'
import { Link, Navigate } from 'react-router-dom'
import { useAuth } from '@/hooks/useAuth'

export default function Signup() {
  const { toast } = useToast()
  const { session } = useAuth()
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)

  if (session) return <Navigate to="/dashboard" replace />

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault()
    
    if (!fullName.trim()) {
      toast({ title: 'Error', description: 'Full name is required', variant: 'destructive' })
      return
    }

    if (password.length < 6) {
      toast({ title: 'Error', description: 'Password must be at least 6 characters', variant: 'destructive' })
      return
    }

    setLoading(true)

    try {
      // Step 1: Sign up the user
      const { data, error } = await supabase.auth.signUp({ 
        email, 
        password,
        options: {
          data: {
            full_name: fullName.trim()
          }
        }
      })

      if (error) {
        throw error
      }

      if (data?.user) {
        // Step 2: Create organization for the user
        const { data: newOrg, error: orgError } = await supabase
          .from('organizations')
          .insert({ 
            name: `${fullName.trim()}'s Organization`
          })
          .select('id')
          .single()

        if (orgError) {
          console.error('Organization creation error:', orgError)
          // Don't fail the signup if org creation fails - it will be handled in useAuth
        }

        // Step 3: Create profile with org_id
        const { error: profileError } = await supabase.from('profiles').upsert({
          id: data.user.id,
          org_id: newOrg?.id || null, // Will be set later if org creation failed
          full_name: fullName.trim(),
        })

        if (profileError) {
          console.error('Profile creation error:', profileError)
          // Don't fail signup - profile will be created in useAuth if needed
        }

        toast({ 
          title: 'Account created successfully!', 
          description: 'Please check your email to verify your account, then sign in.' 
        })
        
        // Redirect to login
        setTimeout(() => {
          window.location.href = '/login'
        }, 1000)
      }
    } catch (error: any) {
      console.error('Signup error:', error)
      toast({ 
        title: 'Signup failed', 
        description: error.message || 'An unexpected error occurred', 
        variant: 'destructive' 
      })
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50">
      <div className="w-full max-w-md">
        <form onSubmit={handleSignup} className="bg-white border rounded-lg shadow-sm p-8 space-y-6">
          <div className="text-center">
            <h1 className="text-2xl font-semibold text-gray-900">Create Account</h1>
            <p className="text-gray-600 mt-2">Sign up to get started with PawnTrack</p>
          </div>
          
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Full Name</label>
              <Input 
                placeholder="Enter your full name" 
                value={fullName} 
                onChange={e => setFullName(e.target.value)} 
                required 
                disabled={loading}
              />
            </div>
            
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Email</label>
              <Input 
                placeholder="Enter your email" 
                type="email" 
                value={email} 
                onChange={e => setEmail(e.target.value)} 
                required 
                disabled={loading}
              />
            </div>
            
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Password</label>
              <Input 
                placeholder="Enter your password" 
                type="password" 
                value={password} 
                onChange={e => setPassword(e.target.value)} 
                required 
                disabled={loading}
                minLength={6}
              />
              <p className="text-xs text-gray-500 mt-1">Must be at least 6 characters</p>
            </div>
          </div>

          <Button 
            className="w-full bg-blue-600 hover:bg-blue-700" 
            disabled={loading} 
            type="submit"
          >
            {loading ? 'Creating Account...' : 'Create Account'}
          </Button>
          
          <p className="text-sm text-gray-600 text-center">
            Already have an account?{' '}
            <Link to="/login" className="text-blue-600 hover:text-blue-700 underline">
              Sign in
            </Link>
          </p>
        </form>
      </div>
    </div>
  )
}