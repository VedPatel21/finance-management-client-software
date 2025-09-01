import { useEffect, useMemo, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/integrations/supabase/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { useToast } from '@/hooks/use-toast'
import { useAuth } from '@/hooks/useAuth'
import { ExportButtons } from '@/components/ExportButtons'
import { enqueue } from '@/lib/offlineQueue'
import { useLocation, useNavigate } from 'react-router-dom'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Search, Filter, SortAsc, SortDesc, User, Phone, CreditCard, Plus, Eye, Edit, Trash2 } from 'lucide-react'

// Helpers
const TEN_DIGITS = /^\d{10}$/

function validatePhone(num: string) {
  return TEN_DIGITS.test(num.trim())
}

async function cropImageToSquare(file: File, outputType: 'image/jpeg' | 'image/png' = 'image/jpeg'): Promise<File> {
  const img = document.createElement('img')
  const url = URL.createObjectURL(file)
  img.src = url
  await new Promise((res, rej) => { img.onload = () => res(null); img.onerror = rej })
  const size = Math.min(img.naturalWidth, img.naturalHeight)
  const sx = Math.floor((img.naturalWidth - size) / 2)
  const sy = Math.floor((img.naturalHeight - size) / 2)
  const canvas = document.createElement('canvas')
  canvas.width = size; canvas.height = size
  const ctx = canvas.getContext('2d')!
  ctx.drawImage(img, sx, sy, size, size, 0, 0, size, size)
  const blob: Blob = await new Promise((resolve) => canvas.toBlob(b => resolve(b as Blob), outputType, 0.9))
  URL.revokeObjectURL(url)
  return new File([blob], file.name.replace(/\.(png|jpg|jpeg)$/i, outputType === 'image/png' ? '.png' : '.jpg'), { type: outputType })
}

// Helper function to get fresh signed URLs for customer photos
async function getCustomerPhotoUrl(customerId: string, orgId: string, storedPath?: string): Promise<string | null> {
  try {
    const photoPath = storedPath || `${orgId}/${customerId}/profile_photo.jpg`
    const { data, error } = await supabase.storage
      .from('customers')
      .createSignedUrl(photoPath, 86400)
    
    if (error || !data?.signedUrl) {
      return null
    }
    
    return data.signedUrl
  } catch (error) {
    console.error('Error getting photo URL:', error)
    return null
  }
}

async function getCustomerIdProofUrl(customerId: string, orgId: string, storedPath?: string): Promise<string | null> {
  try {
    if (storedPath) {
      const { data, error } = await supabase.storage
        .from('customers')
        .createSignedUrl(storedPath, 86400)
      
      if (data?.signedUrl) return data.signedUrl
    }
    
    const extensions = ['jpg', 'png', 'pdf']
    for (const ext of extensions) {
      const path = `${orgId}/${customerId}/id_proof.${ext}`
      const { data } = await supabase.storage
        .from('customers')
        .createSignedUrl(path, 86400)
      
      if (data?.signedUrl) return data.signedUrl
    }
    
    return null
  } catch (error) {
    console.error('Error getting ID proof URL:', error)
    return null
  }
}

export default function Customers() {
  const { toast } = useToast()
  const qc = useQueryClient()
  const { orgId } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const params = new URLSearchParams(location.search)
  const overdueParam = params.get('overdue') === 'true'

  // Base customers
  const { data: customers = [], isLoading: customersLoading } = useQuery({
    queryKey: ['customers'],
    queryFn: async () => (await supabase.from('customers').select('*').order('created_at', { ascending: false })).data || []
  })

  // Enhanced customers with fresh photo URLs
  const { data: customersWithPhotos = [] } = useQuery({
    queryKey: ['customers-with-photos', customers.length, orgId],
    queryFn: async () => {
      if (!customers.length || !orgId) return []
      
      const customersWithUrls = await Promise.all(
        customers.map(async (customer: any) => {
          const freshPhotoUrl = await getCustomerPhotoUrl(customer.id, orgId, customer.profile_photo_url)
          const freshIdProofUrl = await getCustomerIdProofUrl(customer.id, orgId, customer.id_proof_url)
          
          return {
            ...customer,
            fresh_photo_url: freshPhotoUrl,
            fresh_id_proof_url: freshIdProofUrl
          }
        })
      )
      
      return customersWithUrls
    },
    enabled: customers.length > 0 && !!orgId,
    staleTime: 60 * 60 * 1000,
    cacheTime: 2 * 60 * 60 * 1000,
  })

  const displayCustomers = customersWithPhotos.length > 0 ? customersWithPhotos : customers

  // Overdue customer ids
  const { data: overdueCustomerIds } = useQuery({
    queryKey: ['overdue-customer-ids', orgId],
    queryFn: async () => {
      if (!orgId) return new Set<string>()
      const { data: overdueDues } = await supabase
        .from('dues')
        .select('loan_id')
        .eq('org_id', orgId)
        .eq('status', 'overdue')
        .eq('due_type', 'interest')
      const loanIds = Array.from(new Set((overdueDues || []).map((d: any) => d.loan_id).filter(Boolean)))
      if (loanIds.length === 0) return new Set<string>()
      const { data: loans } = await supabase
        .from('loans')
        .select('id, customer_id')
        .in('id', loanIds)
      return new Set<string>((loans || []).map((l: any) => l.customer_id))
    },
    enabled: !!orgId,
  })

  // Aggregations for filters/sorting
  const { data: totalBorrowedMap = {} } = useQuery({
    queryKey: ['customers-total-borrowed', orgId],
    enabled: !!orgId,
    queryFn: async () => {
      const { data: loans } = await supabase.from('loans').select('customer_id, loan_amount')
      const map: Record<string, number> = {}
      for (const l of loans || []) {
        if (!l.customer_id) continue
        map[l.customer_id] = (map[l.customer_id] || 0) + Number(l.loan_amount || 0)
      }
      return map
    }
  })

  const { data: totalInterestPaidMap = {} } = useQuery({
    queryKey: ['customers-total-interest-paid', orgId],
    enabled: !!orgId,
    queryFn: async () => {
      const { data: payments } = await supabase
        .from('payments')
        .select('amount, loan_id, type')
        .eq('type', 'interest')

      const { data: loans } = await supabase
        .from('loans')
        .select('id, customer_id')

      const loanToCustomer = new Map((loans || []).map((l: any) => [l.id, l.customer_id]))
      const map: Record<string, number> = {}
      for (const p of payments || []) {
        const cid = loanToCustomer.get(p.loan_id)
        if (!cid) continue
        map[cid] = (map[cid] || 0) + Number(p.amount || 0)
      }
      return map
    }
  })

  // Realtime: refresh on changes
  useEffect(() => {
    const channel = supabase
      .channel('customers-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'customers' }, () => {
        qc.invalidateQueries({ queryKey: ['customers'] })
        qc.invalidateQueries({ queryKey: ['customers-with-photos'] })
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'loans' }, () => {
        qc.invalidateQueries({ queryKey: ['customers-total-borrowed', orgId] })
        qc.invalidateQueries({ queryKey: ['overdue-customer-ids', orgId] })
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'payments' }, () => qc.invalidateQueries({ queryKey: ['customers-total-interest-paid', orgId] }))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'dues' }, () => qc.invalidateQueries({ queryKey: ['overdue-customer-ids', orgId] }))
      .subscribe()
    return () => { supabase.removeChannel(channel) }
  }, [qc, orgId])

  // Form state
  type FormState = {
    name: string
    phone: string
    alt_phone: string
    id_proof_number: string
    notes: string
    photoFile?: File | null
    idProofFile?: File | null
  }
  const [openForm, setOpenForm] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState<FormState>({ name: '', phone: '', alt_phone: '', id_proof_number: '', notes: '', photoFile: null, idProofFile: null })
  const [previewPhotoUrl, setPreviewPhotoUrl] = useState<string | null>(null)
  const [previewIdProofUrl, setPreviewIdProofUrl] = useState<string | null>(null)
  const filePhotoRef = useRef<HTMLInputElement>(null)
  const fileIdProofRef = useRef<HTMLInputElement>(null)

  const resetForm = () => {
    setForm({ name: '', phone: '', alt_phone: '', id_proof_number: '', notes: '', photoFile: null, idProofFile: null })
    setPreviewPhotoUrl(null)
    setPreviewIdProofUrl(null)
    setEditingId(null)
  }

  useEffect(() => { 
    document.title = 'Customers | PawnTrack'
  }, [])

  // Upload helpers
  async function uploadCustomerMedia(customerId: string, photo?: File | null, idProof?: File | null) {
    let profile_photo_url: string | undefined
    let id_proof_url: string | undefined

    if (photo) {
      if (!/^image\/(jpeg|png)$/.test(photo.type)) throw new Error('Photo must be JPG or PNG')
      if (photo.size > 2 * 1024 * 1024) throw new Error('Photo exceeds 2MB')
      const cropped = await cropImageToSquare(photo, 'image/jpeg')
      const path = `${orgId}/${customerId}/profile_photo.jpg`
      const { error: upErr } = await supabase.storage.from('customers').upload(path, cropped, { upsert: true, contentType: 'image/jpeg', cacheControl: '3600' })
      if (upErr) throw upErr
      profile_photo_url = path
    }

    if (idProof) {
      const isPdf = idProof.type === 'application/pdf'
      const isImg = /^image\/(jpeg|png)$/.test(idProof.type)
      if (!isPdf && !isImg) throw new Error('ID proof must be JPG/PNG/PDF')
      if (isPdf && idProof.size > 5 * 1024 * 1024) throw new Error('PDF exceeds 5MB')
      if (isImg && idProof.size > 2 * 1024 * 1024) throw new Error('Image exceeds 2MB')
      const finalFile = isImg ? idProof : idProof
      const ext = isPdf ? 'pdf' : (/png$/i.test(finalFile.type) ? 'png' : 'jpg')
      const path = `${orgId}/${customerId}/id_proof.${ext}`
      const { error: upErr } = await supabase.storage.from('customers').upload(path, finalFile, { upsert: true, contentType: finalFile.type, cacheControl: '3600' })
      if (upErr) throw upErr
      id_proof_url = path
    }

    return { profile_photo_url, id_proof_url }
  }

  // Create / Update mutations
const saveCustomer = useMutation({
  mutationFn: async () => {
    if (!orgId) throw new Error('Organization not set')
    const { name, phone, alt_phone, id_proof_number, notes, photoFile, idProofFile } = form

    const cleanPhone = phone.replace(/[^0-9]/g, '')
    const cleanAltPhone = alt_phone.replace(/[^0-9]/g, '')

    if (!validatePhone(cleanPhone)) throw new Error('Primary contact must be exactly 10 digits')
    if (cleanAltPhone && !validatePhone(cleanAltPhone)) throw new Error('Alternate contact must be exactly 10 digits')
    if (cleanAltPhone && cleanPhone === cleanAltPhone) throw new Error('Alternate cannot match primary')

    let customerId = editingId

    if (!editingId) {
      // Create new customer
      const payload = { 
        name: name.trim(), 
        phone: cleanPhone, 
        alt_phone: cleanAltPhone || null, 
        id_proof_number: id_proof_number.trim() || null, 
        notes: notes.trim() || null, 
        org_id: orgId 
      }
      const { data, error } = await supabase.from('customers').insert(payload).select('id').single()
      if (error) throw error
      customerId = data!.id as string
    }

    // Upload media and update URLs
    let profile_photo_url: string | null | undefined = null
    let id_proof_url: string | null | undefined = null

    if (photoFile) {
      if (!/^image\/(jpeg|png)$/.test(photoFile.type)) throw new Error('Photo must be JPG or PNG')
      if (photoFile.size > 2 * 1024 * 1024) throw new Error('Photo exceeds 2MB')
      const cropped = await cropImageToSquare(photoFile, 'image/jpeg')
      const path = `${orgId}/${customerId}/profile_photo.jpg`
      const { error: upErr } = await supabase.storage.from('customers').upload(path, cropped, { upsert: true, contentType: 'image/jpeg', cacheControl: '3600' })
      if (upErr) throw upErr
      profile_photo_url = path
    } else if (!photoFile && editingId) {
      // If editing and photo removed, set to null
      profile_photo_url = null
    }

    if (idProofFile) {
      const isPdf = idProofFile.type === 'application/pdf'
      const isImg = /^image\/(jpeg|png)$/.test(idProofFile.type)
      if (!isPdf && !isImg) throw new Error('ID proof must be JPG/PNG/PDF')
      if (isPdf && idProofFile.size > 5 * 1024 * 1024) throw new Error('PDF exceeds 5MB')
      if (isImg && idProofFile.size > 2 * 1024 * 1024) throw new Error('Image exceeds 2MB')
      const finalFile = idProofFile
      const ext = isPdf ? 'pdf' : (/png$/i.test(finalFile.type) ? 'png' : 'jpg')
      const path = `${orgId}/${customerId}/id_proof.${ext}`
      const { error: upErr } = await supabase.storage.from('customers').upload(path, finalFile, { upsert: true, contentType: finalFile.type, cacheControl: '3600' })
      if (upErr) throw upErr
      id_proof_url = path
    } else if (!idProofFile && editingId) {
      id_proof_url = null
    }

    // Always update customer with new URLs (even if null)
    const updatePayload: any = {
      name: name.trim(),
      phone: cleanPhone,
      alt_phone: cleanAltPhone || null,
      id_proof_number: id_proof_number.trim() || null,
      notes: notes.trim() || null,
      org_id: orgId,
      profile_photo_url,
      id_proof_url,
    }

    if (editingId) {
      const { error: upErr } = await supabase.from('customers').update(updatePayload).eq('id', editingId)
      if (upErr) throw upErr
    } else {
      const { error: upErr } = await supabase.from('customers').update(updatePayload).eq('id', customerId)
      if (upErr) throw upErr
    }
  },
    onSuccess: () => {
      toast({ title: editingId ? 'Customer updated' : 'Customer added' })
      setOpenForm(false)
      resetForm()
      qc.invalidateQueries({ queryKey: ['customers'] })
      qc.invalidateQueries({ queryKey: ['customers-with-photos'] })
    },
    onError: async (err: any) => {
      console.error('Save customer error:', err)
      
      const cleanPhone = form.phone.replace(/[^0-9]/g, '')
      const cleanAltPhone = form.alt_phone.replace(/[^0-9]/g, '')
      
      if (!form.name.trim()) {
        toast({ title: 'Error', description: 'Customer name is required' })
        return
      }
      
      if (!validatePhone(cleanPhone)) {
        toast({ title: 'Error', description: 'Valid 10-digit phone number is required' })
        return
      }
      
      if (cleanAltPhone && !validatePhone(cleanAltPhone)) {
        toast({ title: 'Error', description: 'Alternate phone must be 10 digits if provided' })
        return
      }
      
      const dbPayload = { 
        name: form.name.trim(), 
        phone: cleanPhone, 
        alt_phone: cleanAltPhone || null, 
        id_proof_number: form.id_proof_number.trim() || null, 
        notes: form.notes.trim() || null, 
        org_id: orgId
      }
      
      delete (dbPayload as any).photoFile
      delete (dbPayload as any).idProofFile
      delete (dbPayload as any).profile_photo_url
      delete (dbPayload as any).id_proof_url
      
      try {
        await enqueue({ id: crypto.randomUUID(), type: 'create_customer', payload: dbPayload })
        toast({ title: 'Offline', description: 'Saved locally. Will sync when online.' })
        setOpenForm(false)
        resetForm()
      } catch (queueError) {
        console.error('Queue error:', queueError)
        toast({ title: 'Error', description: 'Failed to save customer data' })
      }
    },
  })

  const deleteCustomer = async (id: string) => {
    if (!confirm('Delete this customer?')) return
    const { error } = await supabase.from('customers').delete().eq('id', id)
    if (error) { toast({ title: 'Delete failed', description: error.message }); return }
    toast({ title: 'Customer deleted' })
    qc.invalidateQueries({ queryKey: ['customers'] })
    qc.invalidateQueries({ queryKey: ['customers-with-photos'] })
  }

  // Search / filter / sort state
  const [search, setSearch] = useState('')
  const [sortBy, setSortBy] = useState<'recent' | 'name-asc' | 'name-desc' | 'borrowed-desc' | 'interest-desc'>('recent')
  const [showFilters, setShowFilters] = useState(false)
  const [borrowedMin, setBorrowedMin] = useState<string>('')
  const [borrowedMax, setBorrowedMax] = useState<string>('')
  const [interestMin, setInterestMin] = useState<string>('')
  const [interestMax, setInterestMax] = useState<string>('')

  const visibleCustomers = useMemo(() => {
    let list: any[] = displayCustomers
    if (overdueParam) {
      const set = overdueCustomerIds || new Set<string>()
      list = list.filter((c: any) => set.has(c.id))
    }

    const q = search.trim().toLowerCase()
    if (q) {
      list = list.filter((c: any) =>
        (c.name || '').toLowerCase().includes(q) ||
        (c.phone || '').includes(q) ||
        (c.alt_phone || '').includes(q) ||
        (c.id_proof_number || '').toLowerCase().includes(q)
      )
    }

    const bMin = borrowedMin ? Number(borrowedMin) : -Infinity
    const bMax = borrowedMax ? Number(borrowedMax) : Infinity
    const iMin = interestMin ? Number(interestMin) : -Infinity
    const iMax = interestMax ? Number(interestMax) : Infinity

    list = list.filter((c: any) => {
      const tb = totalBorrowedMap[c.id] || 0
      const ti = totalInterestPaidMap[c.id] || 0
      return tb >= bMin && tb <= bMax && ti >= iMin && ti <= iMax
    })

    list = [...list].sort((a, b) => {
      if (sortBy === 'recent') return new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      if (sortBy === 'name-asc') return (a.name || '').localeCompare(b.name || '')
      if (sortBy === 'name-desc') return (b.name || '').localeCompare(a.name || '')
      if (sortBy === 'borrowed-desc') return (totalBorrowedMap[b.id] || 0) - (totalBorrowedMap[a.id] || 0)
      if (sortBy === 'interest-desc') return (totalInterestPaidMap[b.id] || 0) - (totalInterestPaidMap[a.id] || 0)
      return 0
    })

    return list
  }, [displayCustomers, overdueParam, overdueCustomerIds, search, sortBy, borrowedMin, borrowedMax, interestMin, interestMax, totalBorrowedMap, totalInterestPaidMap])

  // Handlers
  const onPickPhoto = (f?: File | null) => {
    if (!f) {
      setForm(prev => ({ ...prev, photoFile: null }))
      setPreviewPhotoUrl(null)
      return
    }
    setForm(prev => ({ ...prev, photoFile: f }))
    setPreviewPhotoUrl(URL.createObjectURL(f))
  }
  
  const onPickIdProof = (f?: File | null) => {
    if (!f) {
      setForm(prev => ({ ...prev, idProofFile: null }))
      setPreviewIdProofUrl(null)
      return
    }
    setForm(prev => ({ ...prev, idProofFile: f }))
    setPreviewIdProofUrl(URL.createObjectURL(f))
  }

  const openCreate = () => { resetForm(); setOpenForm(true) }
  const openEdit = async (c: any) => {
    setEditingId(c.id)
    setForm({ name: c.name || '', phone: c.phone || '', alt_phone: c.alt_phone || '', id_proof_number: c.id_proof_number || '', notes: c.notes || '', photoFile: null, idProofFile: null })
    
    if (orgId) {
      const freshPhotoUrl = await getCustomerPhotoUrl(c.id, orgId, c.profile_photo_url)
      setPreviewPhotoUrl(freshPhotoUrl)
      
      const freshIdProofUrl = await getCustomerIdProofUrl(c.id, orgId, c.id_proof_url)
      setPreviewIdProofUrl(freshIdProofUrl)
    }
    
    setOpenForm(true)
  }

  const openProfile = (c: any) => {
    navigate(`/customers?profile=${c.id}${overdueParam ? '&overdue=true' : ''}`)
  }

  const profileId = params.get('profile')
  const { data: profileLoans = [] } = useQuery({
    queryKey: ['customer-loans', profileId],
    enabled: !!profileId,
    queryFn: async () => (await supabase.from('loans').select('*').eq('customer_id', profileId)).data || []
  })

  const profileCustomer = useMemo(() => displayCustomers.find((c: any) => c.id === profileId), [displayCustomers, profileId])

  return (
    <div className="min-h-screen bg-slate-50 p-6">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Header Section */}
        <div className="bg-white rounded-lg shadow-sm border p-6">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold text-gray-900">
                Customers {overdueParam && <Badge variant="destructive" className="ml-2">Overdue</Badge>}
              </h1>
              <p className="text-gray-600 mt-1">Manage your customer database and profiles</p>
            </div>
            <div className="flex items-center gap-3">
              <ExportButtons data={visibleCustomers || []} filename="customers" />
              <Button onClick={openCreate} className="bg-blue-600 hover:bg-blue-700">
                <Plus className="w-4 h-4 mr-2" />
                Add Customer
              </Button>
            </div>
          </div>
        </div>

        {/* Search and Filter Section */}
        <div className="bg-white rounded-lg shadow-sm border p-6">
          <div className="flex flex-col lg:flex-row gap-4">
            {/* Search Bar */}
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-4 h-4" />
              <Input 
                placeholder="Search by name, phone, or ID proof..." 
                value={search} 
                onChange={e => setSearch(e.target.value)} 
                className="pl-10 h-10"
              />
            </div>

            {/* Sort Dropdown */}
            <div className="flex items-center gap-2">
              <select 
                className="h-10 rounded-md border border-gray-200 bg-white px-3 text-sm min-w-[180px]" 
                value={sortBy} 
                onChange={e => setSortBy(e.target.value as any)}
              >
                <option value="recent">📅 Most Recent</option>
                <option value="name-asc">🔤 Name A-Z</option>
                <option value="name-desc">🔤 Name Z-A</option>
                <option value="borrowed-desc">💰 Highest Borrowed</option>
                <option value="interest-desc">📈 Highest Interest</option>
              </select>

              {/* Filter Toggle */}
              <Button 
                variant={showFilters ? "default" : "outline"} 
                onClick={() => setShowFilters(!showFilters)}
                className="h-10"
              >
                <Filter className="w-4 h-4 mr-2" />
                Filters
              </Button>
            </div>
          </div>

          {/* Advanced Filters */}
          {showFilters && (
            <div className="mt-4 pt-4 border-t">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                <div>
                  <Label className="text-sm font-medium text-gray-700">Total Borrowed (Min)</Label>
                  <Input 
                    placeholder="₹ 0" 
                    inputMode="numeric" 
                    value={borrowedMin} 
                    onChange={e => setBorrowedMin(e.target.value)} 
                    className="mt-1"
                  />
                </div>
                <div>
                  <Label className="text-sm font-medium text-gray-700">Total Borrowed (Max)</Label>
                  <Input 
                    placeholder="₹ No limit" 
                    inputMode="numeric" 
                    value={borrowedMax} 
                    onChange={e => setBorrowedMax(e.target.value)} 
                    className="mt-1"
                  />
                </div>
                <div>
                  <Label className="text-sm font-medium text-gray-700">Interest Paid (Min)</Label>
                  <Input 
                    placeholder="₹ 0" 
                    inputMode="numeric" 
                    value={interestMin} 
                    onChange={e => setInterestMin(e.target.value)} 
                    className="mt-1"
                  />
                </div>
                <div>
                  <Label className="text-sm font-medium text-gray-700">Interest Paid (Max)</Label>
                  <Input 
                    placeholder="₹ No limit" 
                    inputMode="numeric" 
                    value={interestMax} 
                    onChange={e => setInterestMax(e.target.value)} 
                    className="mt-1"
                  />
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Results Summary */}
        <div className="bg-white rounded-lg shadow-sm border p-4">
          <div className="flex items-center justify-between">
            <div className="text-sm text-gray-600">
              Showing <span className="font-semibold">{visibleCustomers.length}</span> of <span className="font-semibold">{displayCustomers.length}</span> customers
            </div>
            {(borrowedMin || borrowedMax || interestMin || interestMax) && (
              <Button 
                variant="ghost" 
                size="sm" 
                onClick={() => {
                  setBorrowedMin('');
                  setBorrowedMax('');
                  setInterestMin('');
                  setInterestMax('');
                }}
                className="text-blue-600 hover:text-blue-700"
              >
                Clear Filters
              </Button>
            )}
          </div>
        </div>

        {/* Customer Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
          {customersLoading ? (
            // Loading skeletons
            Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="bg-white rounded-lg shadow-sm border p-6 animate-pulse">
                <div className="w-16 h-16 bg-gray-200 rounded-full mx-auto mb-4"></div>
                <div className="h-4 bg-gray-200 rounded mb-2"></div>
                <div className="h-3 bg-gray-200 rounded mb-1"></div>
                <div className="h-3 bg-gray-200 rounded mb-4"></div>
                <div className="flex gap-2">
                  <div className="h-8 bg-gray-200 rounded flex-1"></div>
                  <div className="h-8 bg-gray-200 rounded flex-1"></div>
                </div>
              </div>
            ))
          ) : visibleCustomers.length === 0 ? (
            // Empty state
            <div className="col-span-full">
              <Card className="p-12 text-center">
                <User className="w-16 h-16 text-gray-300 mx-auto mb-4" />
                <h3 className="text-lg font-semibold text-gray-900 mb-2">No customers found</h3>
                <p className="text-gray-600 mb-6">
                  {search || borrowedMin || borrowedMax || interestMin || interestMax
                    ? "Try adjusting your search or filter criteria"
                    : "Get started by adding your first customer"
                  }
                </p>
                {!search && !borrowedMin && !borrowedMax && !interestMin && !interestMax && (
                  <Button onClick={openCreate} className="bg-blue-600 hover:bg-blue-700">
                    <Plus className="w-4 h-4 mr-2" />
                    Add First Customer
                  </Button>
                )}
              </Card>
            </div>
          ) : (
            // Customer cards
            visibleCustomers.map((customer: any) => {
              const isOverdue = overdueCustomerIds?.has(customer.id)
              const totalBorrowed = totalBorrowedMap[customer.id] || 0
              const totalInterest = totalInterestPaidMap[customer.id] || 0

              return (
                <Card key={customer.id} className="group hover:shadow-md transition-all duration-200 bg-white border border-gray-200 hover:border-blue-200">
                  <CardContent className="p-6">
                    {/* Customer Avatar and Status */}
                    <div className="flex items-start justify-between mb-4">
                      <div className="relative">
                        <img
                          src={customer.fresh_photo_url || '/placeholder.svg'}
                          alt={`${customer.name || 'Customer'} photo`}
                          className="w-16 h-16 rounded-full object-cover border-2 border-gray-100"
                          onError={(e) => { 
                            (e.currentTarget as HTMLImageElement).src = '/placeholder.svg'
                          }}
                        />
                        {isOverdue && (
                          <div className="absolute -top-1 -right-1 w-4 h-4 bg-red-500 rounded-full flex items-center justify-center">
                            <span className="text-xs text-white font-bold">!</span>
                          </div>
                        )}
                      </div>
                      {isOverdue && (
                        <Badge variant="destructive" className="text-xs">
                          Overdue
                        </Badge>
                      )}
                    </div>

                    {/* Customer Info */}
                    <div className="space-y-3 mb-6">
                      <div>
                        <h3 className="font-semibold text-gray-900 text-lg truncate" title={customer.name}>
                          {customer.name}
                        </h3>
                      </div>

                      <div className="space-y-1">
                        <div className="flex items-center gap-2 text-sm text-gray-600">
                          <Phone className="w-3 h-3" />
                          <span className="truncate">{customer.phone}</span>
                        </div>
                        {customer.alt_phone && (
                          <div className="flex items-center gap-2 text-sm text-gray-500">
                            <Phone className="w-3 h-3" />
                            <span className="truncate">Alt: {customer.alt_phone}</span>
                          </div>
                        )}
                        {customer.id_proof_number && (
                          <div className="flex items-center gap-2 text-sm text-gray-500">
                            <CreditCard className="w-3 h-3" />
                            <span className="truncate">{customer.id_proof_number}</span>
                          </div>
                        )}
                      </div>

                      {/* Financial Summary */}
                      <div className="bg-gray-50 rounded-lg p-3 space-y-2">
                        <div className="flex justify-between items-center">
                          <span className="text-xs text-gray-600">Total Borrowed:</span>
                          <span className="text-sm font-semibold text-gray-900">₹{totalBorrowed.toLocaleString()}</span>
                        </div>
                        <div className="flex justify-between items-center">
                          <span className="text-xs text-gray-600">Interest Paid:</span>
                          <span className="text-sm font-semibold text-green-600">₹{totalInterest.toLocaleString()}</span>
                        </div>
                      </div>
                    </div>

                    {/* Action Buttons */}
                    <div className="flex gap-2">
                      <Button 
                        variant="outline" 
                        size="sm" 
                        onClick={() => openProfile(customer)}
                        className="flex-1 text-xs hover:bg-blue-50 hover:text-blue-700 hover:border-blue-200"
                      >
                        <Eye className="w-3 h-3 mr-1" />
                        View
                      </Button>
                      <Button 
                        variant="outline" 
                        size="sm" 
                        onClick={() => openEdit(customer)}
                        className="flex-1 text-xs hover:bg-amber-50 hover:text-amber-700 hover:border-amber-200"
                      >
                        <Edit className="w-3 h-3 mr-1" />
                        Edit
                      </Button>
                      <Button 
                        variant="outline" 
                        size="sm" 
                        onClick={() => deleteCustomer(customer.id)}
                        className="px-3 text-xs hover:bg-red-50 hover:text-red-700 hover:border-red-200"
                      >
                        <Trash2 className="w-3 h-3" />
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              )
            })
          )}
        </div>

        {/* Create/Edit Customer Modal */}
        <Dialog open={openForm} onOpenChange={setOpenForm}>
          <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="text-xl font-semibold">
                {editingId ? 'Edit Customer' : 'Add New Customer'}
              </DialogTitle>
              <DialogDescription>
                {editingId ? 'Update customer information and files' : 'Create a new customer profile with their details'}
              </DialogDescription>
            </DialogHeader>
            
            <div className="space-y-6">
              {/* Basic Information */}
              <div className="bg-gray-50 p-4 rounded-lg">
                <h3 className="font-medium text-gray-900 mb-4">Basic Information</h3>
                <div className="grid gap-4 md:grid-cols-2">
                  <div className="space-y-2">
                    <Label className="text-sm font-medium">Full Name *</Label>
                    <Input 
                      value={form.name} 
                      onChange={e => setForm({ ...form, name: e.target.value })} 
                      placeholder="Enter customer's full name"
                      required 
                    />
                  </div>
                  <div className="space-y-2">
                    <Label className="text-sm font-medium">ID Proof Number</Label>
                    <Input 
                      placeholder="e.g., Aadhaar, PAN, License" 
                      value={form.id_proof_number} 
                      onChange={e => setForm({ ...form, id_proof_number: e.target.value })} 
                    />
                  </div>
                </div>
              </div>

              {/* Contact Information */}
              <div className="bg-blue-50 p-4 rounded-lg">
                <h3 className="font-medium text-gray-900 mb-4">Contact Information</h3>
                <div className="grid gap-4 md:grid-cols-2">
                  <div className="space-y-2">
                    <Label className="text-sm font-medium">Primary Phone *</Label>
                    <Input 
                      inputMode="numeric" 
                      pattern="[0-9]{10}" 
                      placeholder="10 digits only" 
                      maxLength={10}
                      value={form.phone} 
                      onChange={e => {
                        const cleaned = e.target.value.replace(/[^0-9]/g, '').slice(0, 10)
                        setForm({ ...form, phone: cleaned })
                      }} 
                      required 
                    />
                    {form.phone && !validatePhone(form.phone) && (
                      <div className="text-xs text-red-500">Must be exactly 10 digits</div>
                    )}
                  </div>
                  <div className="space-y-2">
                    <Label className="text-sm font-medium">
                      Alternate Phone 
                      <span className="text-gray-500 text-xs ml-1">(Optional)</span>
                    </Label>
                    <Input 
                      inputMode="numeric" 
                      pattern="[0-9]{10}" 
                      placeholder="10 digits only" 
                      maxLength={10}
                      value={form.alt_phone} 
                      onChange={e => {
                        const cleaned = e.target.value.replace(/[^0-9]/g, '').slice(0, 10)
                        setForm({ ...form, alt_phone: cleaned })
                      }} 
                    />
                    {form.alt_phone && !validatePhone(form.alt_phone) && (
                      <div className="text-xs text-red-500">Must be exactly 10 digits</div>
                    )}
                  </div>
                </div>
              </div>

              {/* File Uploads */}
              <div className="bg-green-50 p-4 rounded-lg">
                <h3 className="font-medium text-gray-900 mb-4">Documents</h3>
                <div className="grid gap-4 md:grid-cols-2">
                  <div className="space-y-2">
                    <Label className="text-sm font-medium">Customer Photo</Label>
                    <Input 
                      ref={filePhotoRef} 
                      type="file" 
                      accept="image/jpeg,image/png" 
                      onChange={e => onPickPhoto(e.target.files?.[0])} 
                    />
                    <div className="text-xs text-gray-500">JPG/PNG, max 2MB</div>
                    {previewPhotoUrl && (
                      <div className="space-y-2">
                        <img src={previewPhotoUrl} alt="Preview" className="h-20 w-20 rounded-lg object-cover border" />
                        <Button 
                          type="button" 
                          variant="outline" 
                          size="sm" 
                          onClick={() => {
                            setPreviewPhotoUrl(null)
                            setForm(prev => ({ ...prev, photoFile: null }))
                            if (filePhotoRef.current) filePhotoRef.current.value = ''
                          }}
                        >
                          Remove Photo
                        </Button>
                      </div>
                    )}
                  </div>
                  <div className="space-y-2">
                    <Label className="text-sm font-medium">ID Proof Document</Label>
                    <Input 
                      ref={fileIdProofRef} 
                      type="file" 
                      accept="image/jpeg,image/png,application/pdf" 
                      onChange={e => onPickIdProof(e.target.files?.[0])} 
                    />
                    <div className="text-xs text-gray-500">JPG/PNG ≤2MB or PDF ≤5MB</div>
                    {previewIdProofUrl && (
                      <div className="space-y-2">
                        {previewIdProofUrl.includes('blob:') ? (
                          <div className="text-xs text-gray-600 p-2 bg-gray-100 rounded">
                            📄 {fileIdProofRef.current?.files?.[0]?.name}
                          </div>
                        ) : (
                          <div className="text-xs">
                            <a href={previewIdProofUrl} target="_blank" rel="noreferrer" className="text-blue-600 underline">
                              📄 View existing document
                            </a>
                          </div>
                        )}
                        <Button 
                          type="button" 
                          variant="outline" 
                          size="sm" 
                          onClick={() => {
                            setPreviewIdProofUrl(null)
                            setForm(prev => ({ ...prev, idProofFile: null }))
                            if (fileIdProofRef.current) fileIdProofRef.current.value = ''
                          }}
                        >
                          Remove Document
                        </Button>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Notes */}
              <div className="space-y-2">
                <Label className="text-sm font-medium">Additional Notes</Label>
                <Textarea 
                  rows={3} 
                  value={form.notes} 
                  onChange={e => setForm({ ...form, notes: e.target.value })} 
                  placeholder="Any additional information about the customer..."
                  className="resize-none"
                />
              </div>
            </div>
            
            <DialogFooter className="gap-2">
              <Button variant="outline" onClick={() => setOpenForm(false)}>
                Cancel
              </Button>
              <Button 
                onClick={() => saveCustomer.mutate()} 
                disabled={saveCustomer.isPending}
                className="bg-blue-600 hover:bg-blue-700"
              >
                {saveCustomer.isPending ? 'Saving...' : (editingId ? 'Update Customer' : 'Create Customer')}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Profile Modal */}
        <Dialog open={!!profileId} onOpenChange={(o) => { if (!o) { params.delete('profile'); navigate({ pathname: '/customers', search: params.toString() }) } }}>
          <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="text-xl font-semibold">Customer Profile</DialogTitle>
              <DialogDescription>
                Complete customer information and loan history
              </DialogDescription>
            </DialogHeader>
            {profileCustomer ? (
              <div className="space-y-6">
                {/* Customer Header */}
                <div className="bg-gradient-to-r from-blue-50 to-indigo-50 p-6 rounded-lg">
                  <div className="flex items-center gap-6">
                    <img 
                      src={profileCustomer.fresh_photo_url || '/placeholder.svg'} 
                      alt={`${profileCustomer.name} photo`} 
                      className="h-24 w-24 rounded-full object-cover border-4 border-white shadow-lg" 
                      onError={(e) => { (e.currentTarget as HTMLImageElement).src = '/placeholder.svg' }} 
                    />
                    <div className="space-y-2">
                      <h2 className="text-2xl font-bold text-gray-900">{profileCustomer.name}</h2>
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 text-gray-600">
                          <Phone className="w-4 h-4" />
                          <span>{profileCustomer.phone}</span>
                        </div>
                        {profileCustomer.alt_phone && (
                          <div className="flex items-center gap-2 text-gray-600">
                            <Phone className="w-4 h-4" />
                            <span>Alt: {profileCustomer.alt_phone}</span>
                          </div>
                        )}
                        {profileCustomer.id_proof_number && (
                          <div className="flex items-center gap-2 text-gray-600">
                            <CreditCard className="w-4 h-4" />
                            <span>{profileCustomer.id_proof_number}</span>
                          </div>
                        )}
                        {profileCustomer.fresh_id_proof_url && (
                          <a href={profileCustomer.fresh_id_proof_url} target="_blank" rel="noreferrer" className="text-blue-600 underline text-sm">
                            📄 View ID Proof Document
                          </a>
                        )}
                      </div>
                    </div>
                    <div className="ml-auto text-right">
                      <div className="bg-white p-4 rounded-lg shadow-sm">
                        <div className="text-sm text-gray-600">Total Borrowed</div>
                        <div className="text-2xl font-bold text-gray-900">₹{(totalBorrowedMap[profileCustomer.id] || 0).toLocaleString()}</div>
                        <div className="text-sm text-green-600 mt-1">Interest Paid: ₹{(totalInterestPaidMap[profileCustomer.id] || 0).toLocaleString()}</div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Loan History */}
                <div className="grid gap-6 md:grid-cols-2">
                  <Card>
                    <CardHeader className="pb-3">
                      <CardTitle className="text-lg text-green-600">Active Loans</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      {profileLoans.filter((l: any) => l.status === 'active').length === 0 ? (
                        <div className="text-center py-4 text-gray-500">
                          <CreditCard className="w-8 h-8 mx-auto mb-2 text-gray-300" />
                          <p className="text-sm">No active loans</p>
                        </div>
                      ) : (
                        profileLoans.filter((l: any) => l.status === 'active').map((l: any) => (
                          <div key={l.id} className="flex items-center justify-between p-3 bg-green-50 rounded-lg">
                            <div>
                              <div className="font-medium">#{l.id.slice(0, 8)}</div>
                              <div className="text-sm text-gray-600">₹{Number(l.loan_amount).toLocaleString()}</div>
                            </div>
                            <Button variant="outline" size="sm" onClick={() => navigate(`/loans?loan_id=${l.id}`)}>
                              View Details
                            </Button>
                          </div>
                        ))
                      )}
                    </CardContent>
                  </Card>

                  <Card>
                    <CardHeader className="pb-3">
                      <CardTitle className="text-lg text-gray-600">Closed Loans</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      {profileLoans.filter((l: any) => l.status === 'closed').length === 0 ? (
                        <div className="text-center py-4 text-gray-500">
                          <CreditCard className="w-8 h-8 mx-auto mb-2 text-gray-300" />
                          <p className="text-sm">No closed loans</p>
                        </div>
                      ) : (
                        profileLoans.filter((l: any) => l.status === 'closed').map((l: any) => (
                          <div key={l.id} className="flex items-center justify-between p-3 bg-gray-50 rounded-lg">
                            <div>
                              <div className="font-medium">#{l.id.slice(0, 8)}</div>
                              <div className="text-sm text-gray-600">₹{Number(l.loan_amount).toLocaleString()}</div>
                            </div>
                            <Button variant="outline" size="sm" onClick={() => navigate(`/loans?loan_id=${l.id}`)}>
                              View Details
                            </Button>
                          </div>
                        ))
                      )}
                    </CardContent>
                  </Card>
                </div>

                {/* Notes Section */}
                {profileCustomer.notes && (
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-lg">Notes</CardTitle>
                    </CardHeader>
                    <CardContent>
                      <p className="text-gray-700 whitespace-pre-wrap">{profileCustomer.notes}</p>
                    </CardContent>
                  </Card>
                )}

                {/* Action Buttons */}
                <div className="flex flex-wrap gap-3 pt-4 border-t">
                  <Button 
                    onClick={() => navigate(`/loans?customer_id=${profileCustomer.id}`)}
                    className="bg-blue-600 hover:bg-blue-700"
                  >
                    <Plus className="w-4 h-4 mr-2" />
                    Create New Loan
                  </Button>
                  <Button 
                    variant="outline" 
                    onClick={async () => {
                      await supabase.from('notifications').insert({ 
                        title: 'Payment reminder', 
                        body: `Payment reminder for ${profileCustomer.name}`, 
                        org_id: orgId 
                      })
                      toast({ title: 'Reminder sent', description: 'Payment reminder scheduled successfully' })
                    }}
                  >
                    📨 Send Payment Reminder
                  </Button>
                  <Button 
                    variant="outline" 
                    onClick={() => openEdit(profileCustomer)}
                  >
                    <Edit className="w-4 h-4 mr-2" />
                    Edit Customer
                  </Button>
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-center py-12">
                <div className="text-center">
                  <div className="w-8 h-8 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
                  <p className="text-gray-500">Loading customer profile...</p>
                </div>
              </div>
            )}
          </DialogContent>
        </Dialog>
      </div>
    </div>
  )
}