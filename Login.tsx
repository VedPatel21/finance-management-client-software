import { useState } from 'react'
import { supabase } from '@/integrations/supabase/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useToast } from '@/hooks/use-toast'
import { Link, Navigate } from 'react-router-dom'
import { useAuth } from '@/hooks/useAuth'

export default function Login() {
  const { toast } = useToast()
  const { session } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)

  if (session) return <Navigate to="/dashboard" replace />

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)

    try {
      const { data, error } = await supabase.auth.signInWithPassword({ 
        email, 
        password 
      })

      if (error) {
        throw error
      }

      if (data?.user) {
        toast({ 
          title: 'Welcome back!', 
          description: 'Successfully signed in.' 
        })
        
        // Let useAuth handle the organization setup
        // Redirect will happen automatically via Navigate component
      }
    } catch (error: any) {
      console.error('Login error:', error)
      toast({ 
        title: 'Login failed', 
        description: error.message || 'Invalid email or password', 
        variant: 'destructive' 
      })
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50">
      <div className="w-full max-w-md">
        <form onSubmit={handleLogin} className="bg-white border rounded-lg shadow-sm p-8 space-y-6">
          <div className="text-center">
            <h1 className="text-2xl font-semibold text-gray-900">Welcome Back</h1>
            <p className="text-gray-600 mt-2">Sign in to your PawnTrack account</p>
          </div>
          
          <div className="space-y-4">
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
              />
            </div>
          </div>

          <Button 
            className="w-full bg-blue-600 hover:bg-blue-700" 
            disabled={loading} 
            type="submit"
          >
            {loading ? 'Signing In...' : 'Sign In'}
          </Button>
          
          <p className="text-sm text-gray-600 text-center">
            Don't have an account?{' '}
            <Link to="/signup" className="text-blue-600 hover:text-blue-700 underline">
              Sign up
            </Link>
          </p>
        </form>
      </div>
    </div>
  )
}