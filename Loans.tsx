import React, { useEffect, useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog'
import { Search, Plus, Eye, Edit, Trash2, DollarSign, X, User, Phone, AlertTriangle, Calendar, CreditCard, FileImage, CheckCircle, Clock, XCircle, Filter, SortAsc, UserCheck, Wallet } from 'lucide-react'
import { AssetImageUpload } from '@/components/AssetImageUpload' // Import your actual component
import { cn } from '@/lib/utils'
import { supabase } from '@/integrations/supabase/client'
import { useAuth } from '@/hooks/useAuth'

// Mock data and utilities for demonstration

const calculateMonthlyInterest = (amount, ratePercent) => {
  const amt = Number(amount)
  const rate = Number(ratePercent)
  if (!amt || !rate) return 0
  return Math.round((amt * rate) / 100)
}

const formatDate = (dateString) => {
  return new Date(dateString).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric'
  })
}

const addMonths = (date, months) => {
  const result = new Date(date)
  result.setMonth(result.getMonth() + months)
  return result
}

// Mock implementation for demonstration

import { CustomerPickerModal } from '@/components/CustomerPickerModal';


export default function Loans() {
  const { orgId } = useAuth()
  const qc = useQueryClient()

  // All state declarations first - this is crucial for hook order
  const [search, setSearch] = useState('')
  const [filters, setFilters] = useState({
    status: 'all',
    type: 'all',
    amountMin: '',
    amountMax: '',
    dueDateFrom: '',
    dueDateTo: ''
  })
  const [sort, setSort] = useState('created_at_desc')
  const [showForm, setShowForm] = useState(false)
  const [editingLoan, setEditingLoan] = useState(null)
  const [showCustomerPicker, setShowCustomerPicker] = useState(false)
  const [showLoanDetails, setShowLoanDetails] = useState(null)
  const [selectedCustomer, setSelectedCustomer] = useState(null)
  const [assetImages, setAssetImages] = useState([])
  const [confirmDelete, setConfirmDelete] = useState(null)
  const [confirmClose, setConfirmClose] = useState(null)
  const [paymentModal, setPaymentModal] = useState(null)
  const [toast, setToast] = useState(null)

  const [form, setForm] = useState({
    loan_amount: '',
    asset_type: 'gold',
    asset_description: '',
    asset_value: '',
    interest_rate_percent: '2.5',
    start_date: new Date().toISOString().split('T')[0],
    due_date: addMonths(new Date(), 1).toISOString().split('T')[0],
    term_months: '12',
    notes: ''
  })

  // All queries and mutations after state - maintaining hook order
  // Fetch loans with customer data
const { data: loans = [], isLoading: loansLoading, error: loansError } = useQuery({
  queryKey: ['loans', orgId],
  queryFn: async () => {
    if (!orgId) return []
    const { data, error } = await supabase
      .from('loans')
      .select(`
        *,
        customer:customers(*)
      `)
      .eq('org_id', orgId)
      .order('created_at', { ascending: false })
    
    if (error) throw error
    
    // Process loan_assets_url to convert to assets array format
    const processedData = (data || []).map(loan => ({
      ...loan,
      assets: loan.loan_assets_url ? loan.loan_assets_url.split(',').map((url, index) => ({
        id: `${loan.id}-${index}`,
        url: url.trim(),
        name: `Asset ${index + 1}`,
        uploaded_at: loan.created_at
      })) : []
    }))
    
    return processedData
  },
  enabled: !!orgId
})


  // Fetch customers
  const { data: customers = [], isLoading: customersLoading, error: customersError } = useQuery({
    queryKey: ['customers', orgId],
    queryFn: async () => {
      if (!orgId) return []
      const { data, error } = await supabase
        .from('customers')
        .select('*')
        .eq('org_id', orgId)
        .order('created_at', { ascending: false })
      
      if (error) throw error
      return data || []
    },
    enabled: !!orgId
  })

const saveLoan = useMutation({
  mutationFn: async () => {
    if (!orgId || !selectedCustomer) throw new Error('Organization or customer not set')
    
    // Convert assetImages array to comma-separated URL string
    const assetUrls = assetImages
      .filter(img => img.url)
      .map(img => img.url)
      .join(',')

    // Calculate monthly interest
    const monthlyInterest = calculateMonthlyInterest(form.loan_amount, form.interest_rate_percent)

    const loanData = {
      customer_id: selectedCustomer.id,
      loan_amount: Number(form.loan_amount),
      asset_type: form.asset_type,
      asset_description: form.asset_description,
      asset_value: form.asset_value ? Number(form.asset_value) : null,
      interest_rate_percent: Number(form.interest_rate_percent),
      start_date: form.start_date,
      due_date: form.due_date,
      next_due_date: form.due_date,
      term_months: form.term_months ? Number(form.term_months) : null,
      notes: form.notes || null,
      org_id: orgId,
      remaining_principal: Number(form.loan_amount),
      status: 'active',
      loan_assets_url: assetUrls || null,
      monthly_interest: monthlyInterest // <-- Add this line
    }

    if (editingLoan) {
      const { error } = await supabase
        .from('loans')
        .update(loanData)
        .eq('id', editingLoan.id)
      
      if (error) throw error
    } else {
      const { error } = await supabase
        .from('loans')
        .insert(loanData)
      
      if (error) throw error
    }
  },
  onSuccess: () => {
    showToast(editingLoan ? 'Loan updated successfully' : 'Loan created successfully')
    resetForm()
    setShowForm(false)
    qc.invalidateQueries({ queryKey: ['loans', orgId] })
  },
  onError: (error) => {
    console.error('Save loan error:', error)
    showToast('Failed to save loan', 'destructive')
  }
})

const handleAssetImagesChange = (newImages) => {
  setAssetImages(newImages)
}

  // All useEffect hooks after queries
  // Realtime subscriptions
  useEffect(() => {
    if (!orgId) return

    const channel = supabase
      .channel('loans-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'loans' }, () => {
        qc.invalidateQueries({ queryKey: ['loans', orgId] })
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'customers' }, () => {
        qc.invalidateQueries({ queryKey: ['customers', orgId] })
      })
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [qc, orgId])

  // All useMemo hooks at the end
  // Filter and sort loans
  const filteredLoans = useMemo(() => {
    let result = loans || []

    // Search
    if (search) {
      const searchLower = search.toLowerCase()
      result = result.filter(loan => {
        const customerName = loan.customer?.name || '';
        return (
          loan.id.toLowerCase().includes(searchLower) ||
          customerName.toLowerCase().includes(searchLower) ||
          loan.asset_type.toLowerCase().includes(searchLower) ||
          loan.asset_description.toLowerCase().includes(searchLower)
        );
      })
    }

    // Filters
    if (filters.status && filters.status !== 'all') result = result.filter(l => l.status === filters.status)
    if (filters.type && filters.type !== 'all') result = result.filter(l => l.asset_type === filters.type)
    if (filters.amountMin) result = result.filter(l => l.loan_amount >= Number(filters.amountMin))
    if (filters.amountMax) result = result.filter(l => l.loan_amount <= Number(filters.amountMax))
    if (filters.dueDateFrom) result = result.filter(l => l.due_date >= filters.dueDateFrom)
    if (filters.dueDateTo) result = result.filter(l => l.due_date <= filters.dueDateTo)

    // Sort
    switch (sort) {
      case 'amount_desc':
        result.sort((a, b) => b.loan_amount - a.loan_amount)
        break
      case 'amount_asc':
        result.sort((a, b) => a.loan_amount - b.loan_amount)
        break
      case 'due_date_asc':
        result.sort((a, b) => new Date(a.due_date).getTime() - new Date(b.due_date).getTime())
        break
      case 'due_date_desc':
        result.sort((a, b) => new Date(b.due_date).getTime() - new Date(a.due_date).getTime())
        break
      default:
        result.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    }

    return result
  }, [loans, search, filters, sort])

  const canSave = useMemo(() => 
    selectedCustomer && 
    Number(form.loan_amount) > 0 && 
    form.asset_description && 
    assetImages.length > 0
  , [selectedCustomer, form, assetImages])

  // Generate temporary loan ID for new loans (for asset upload)
  const tempLoanId = useMemo(() => {
    if (editingLoan) return editingLoan.id
    return `temp-${Date.now()}-${Math.random().toString(36).substring(2)}`
  }, [editingLoan])

  // Show toast
  const showToast = (message, variant = 'default') => {
    setToast({ message, variant })
    setTimeout(() => setToast(null), 3000)
  }

  const resetForm = () => {
    setForm({
      loan_amount: '',
      asset_type: 'gold',
      asset_description: '',
      asset_value: '',
      interest_rate_percent: '2.5',
      start_date: new Date().toISOString().split('T')[0],
      due_date: addMonths(new Date(), 1).toISOString().split('T')[0],
      term_months: '12',
      notes: ''
    })
    setSelectedCustomer(null)
    setAssetImages([])
    setEditingLoan(null)
  }

  const handleCustomerSelect = (customer) => {
    setSelectedCustomer(customer)
    setShowCustomerPicker(false)
  }

  // Update the form submission
  const handleSaveLoan = (e) => {
    e.preventDefault()
    if (!selectedCustomer) {
      showToast('Please select a customer', 'destructive')
      return
    }
    
    if (assetImages.length === 0) {
      showToast('Please upload at least one asset image', 'destructive')
      return
    }

    saveLoan.mutate()
  }

  const editLoan = (loan) => {
    setEditingLoan(loan)
    setSelectedCustomer(loan.customer)
    setAssetImages(loan.assets || [])
    setForm({
      loan_amount: loan.loan_amount.toString(),
      asset_type: loan.asset_type,
      asset_description: loan.asset_description,
      asset_value: loan.asset_value?.toString() || '',
      interest_rate_percent: loan.interest_rate_percent.toString(),
      start_date: loan.start_date,
      due_date: loan.due_date,
      term_months: loan.term_months?.toString() || '12',
      notes: loan.notes || ''
    })
    setShowForm(true)
  }

  const deleteLoan = async () => {
    if (!confirmDelete) return
    
    try {
      const { error } = await supabase
        .from('loans')
        .delete()
        .eq('id', confirmDelete)
      
      if (error) throw error
      
      showToast('Loan deleted successfully')
      qc.invalidateQueries({ queryKey: ['loans', orgId] })
    } catch (error) {
      console.error('Delete error:', error)
      showToast('Failed to delete loan', 'destructive')
    }
    
    setConfirmDelete(null)
  }

  const closeLoan = async () => {
    if (!confirmClose) return
    
    try {
      const { error } = await supabase
        .from('loans')
        .update({ 
          status: 'closed',
          remaining_principal: 0
        })
        .eq('id', confirmClose.id)
      
      if (error) throw error
      
      showToast('Loan closed successfully')
      qc.invalidateQueries({ queryKey: ['loans', orgId] })
    } catch (error) {
      console.error('Close loan error:', error)
      showToast('Failed to close loan', 'destructive')
    }
    
    setConfirmClose(null)
  }

  const recordPayment = () => {
    showToast('Payment recorded successfully')
    setPaymentModal(null)
  }

  const getStatusBadge = (status) => {
    const statusConfig = {
      active: { variant: 'default', icon: Clock, label: 'Active' },
      overdue: { variant: 'destructive', icon: AlertTriangle, label: 'Overdue' },
      closed: { variant: 'secondary', icon: CheckCircle, label: 'Closed' }
    }

    const config = statusConfig[status] || { variant: 'outline', icon: XCircle, label: status }
    const Icon = config.icon

    return (
      <Badge variant={config.variant} className="flex items-center gap-1">
        <Icon className="w-3 h-3" />
        {config.label}
      </Badge>
    )
  }

  const getStatusColor = (status) => {
    switch (status) {
      case 'active': return 'border-l-green-500'
      case 'overdue': return 'border-l-red-500'
      case 'closed': return 'border-l-gray-500'
      default: return 'border-l-blue-500'
    }
  }

  // Loading and error states handled after all hooks are declared
  if (loansLoading || customersLoading) {
    return <div>Loading...</div>
  }

  if (loansError || customersError) {
    return <div>Error loading data</div>
  }

  return (
    <div className="space-y-6 p-6">
      {/* Toast */}
      {toast && (
        <div className={`fixed top-4 right-4 z-50 p-4 rounded-lg shadow-lg ${
          toast.variant === 'destructive' ? 'bg-red-500 text-white' : 'bg-green-500 text-white'
        }`}>
          {toast.message}
        </div>
      )}

      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Loans</h1>
          <p className="text-muted-foreground">Manage loans, assets, and track payments</p>
        </div>
        <Button onClick={() => setShowForm(true)} size="lg">
          <Plus className="w-4 h-4 mr-2" />
          New Loan
        </Button>
      </div>

      {/* Quick Stats */}
      <div className="grid gap-4 md:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Active</CardTitle>
            <DollarSign className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{filteredLoans.filter(l => l.status === 'active').length}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Overdue</CardTitle>
            <AlertTriangle className="h-4 w-4 text-destructive" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-destructive">
              {filteredLoans.filter(l => l.status === 'overdue').length}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Amount</CardTitle>
            <CreditCard className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              ${filteredLoans.reduce((sum, loan) => sum + loan.loan_amount, 0).toLocaleString()}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">This Month</CardTitle>
            <Calendar className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {filteredLoans.filter(l => new Date(l.created_at).getMonth() === new Date().getMonth()).length}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Search and Filters */}
      <Card>
        <CardContent className="p-6">
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                placeholder="Search loans..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-10"
              />
            </div>
            
            <Select value={filters.status} onValueChange={(v) => setFilters({...filters, status: v})}>
              <SelectTrigger>
                <SelectValue placeholder="Filter by status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                <SelectItem value="active">Active</SelectItem>
                <SelectItem value="overdue">Overdue</SelectItem>
                <SelectItem value="closed">Closed</SelectItem>
              </SelectContent>
            </Select>

            <Select value={filters.type} onValueChange={(v) => setFilters({...filters, type: v})}>
              <SelectTrigger>
                <SelectValue placeholder="Filter by type" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All types</SelectItem>
                <SelectItem value="gold">Gold</SelectItem>
                <SelectItem value="car">Vehicle</SelectItem>
                <SelectItem value="property">Property</SelectItem>
                <SelectItem value="other">Other</SelectItem>
              </SelectContent>
            </Select>

            <Select value={sort} onValueChange={setSort}>
              <SelectTrigger>
                <SelectValue placeholder="Sort by" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="created_at_desc">Newest first</SelectItem>
                <SelectItem value="created_at_asc">Oldest first</SelectItem>
                <SelectItem value="amount_desc">Highest amount</SelectItem>
                <SelectItem value="amount_asc">Lowest amount</SelectItem>
                <SelectItem value="due_date_asc">Due soonest</SelectItem>
                <SelectItem value="due_date_desc">Due latest</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="grid gap-4 md:grid-cols-4 mt-4">
            <Input
              type="number"
              placeholder="Min amount"
              value={filters.amountMin}
              onChange={(e) => setFilters({...filters, amountMin: e.target.value})}
            />
            <Input
              type="number"
              placeholder="Max amount"
              value={filters.amountMax}
              onChange={(e) => setFilters({...filters, amountMax: e.target.value})}
            />
            <Input
              type="date"
              placeholder="Due from"
              value={filters.dueDateFrom}
              onChange={(e) => setFilters({...filters, dueDateFrom: e.target.value})}
            />
            <Input
              type="date"
              placeholder="Due to"
              value={filters.dueDateTo}
              onChange={(e) => setFilters({...filters, dueDateTo: e.target.value})}
            />
          </div>
        </CardContent>
      </Card>

      {/* Loans List */}
      <Card>
        <CardHeader>
          <CardTitle>Loans ({filteredLoans.length})</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            {filteredLoans.map((loan) => (
              <div key={loan.id} className={`border-l-4 ${getStatusColor(loan.status)} bg-card rounded-lg border border-border`}>
                <div className="flex items-center gap-4 p-6">
                  <Avatar className="w-12 h-12">
                    <AvatarImage src={loan.customer?.profile_photo_url} />
                    <AvatarFallback>
                      <User className="w-6 h-6" />
                    </AvatarFallback>
                  </Avatar>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-3 mb-2">
                      <h3 className="font-semibold text-lg">{loan.customer?.name}</h3>
                      {getStatusBadge(loan.status)}
                      <Badge variant="outline" className="text-xs">
                        ID: {loan.id}
                      </Badge>
                    </div>
                    
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
                      <div className="flex items-center gap-2">
                        <DollarSign className="w-4 h-4 text-muted-foreground" />
                        <span className="font-medium">${loan.loan_amount.toLocaleString()}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <Calendar className="w-4 h-4 text-muted-foreground" />
                        <span>Due: {formatDate(loan.due_date)}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <CreditCard className="w-4 h-4 text-muted-foreground" />
                        <span className="capitalize">{loan.asset_type}</span>
                      </div>
                    <div className="flex items-center gap-2">
                      <FileImage className="w-4 h-4 text-muted-foreground" />
                      <span>{loan.assets?.length || 0} images</span>
                    </div>
                    </div>

                    <div className="mt-2 text-sm text-muted-foreground">
                      {loan.asset_description}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {loan.status === 'active' && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setPaymentModal({ loan, amount: '' })}
                      >
                        Record Payment
                      </Button>
                    )}
                    
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setShowLoanDetails(loan)}
                    >
                      <Eye className="w-4 h-4" />
                    </Button>
                    
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => editLoan(loan)}
                    >
                      <Edit className="w-4 h-4" />
                    </Button>

                    {loan.status === 'active' && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setConfirmClose(loan)}
                      >
                        Close
                      </Button>
                    )}
                    
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setConfirmDelete(loan.id)}
                    >
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </div>
                </div>
              </div>
            ))}
            
            {filteredLoans.length === 0 && (
              <div className="text-center py-16">
                <FileImage className="w-16 h-16 mx-auto mb-4 text-muted-foreground" />
                <h3 className="text-lg font-medium mb-2">No loans found</h3>
                <p className="text-muted-foreground mb-4">
                  No loans match your current search and filter criteria.
                </p>
                <Button onClick={() => setShowForm(true)}>
                  <Plus className="w-4 h-4 mr-2" />
                  Create your first loan
                </Button>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Loan Form Modal */}
      <Dialog open={showForm} onOpenChange={(open) => {
        setShowForm(open)
        if (!open) resetForm()
      }}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingLoan ? 'Edit Loan' : 'Create New Loan'}</DialogTitle>
          </DialogHeader>
          
              <form onSubmit={handleSaveLoan} className="space-y-6">
              <div className="space-y-2">
              <label className="text-sm font-medium">Customer *</label>
              {selectedCustomer ? (
                <div className="flex items-center gap-3 p-4 border rounded-lg bg-accent/20">
                  <Avatar className="w-12 h-12">
                    <AvatarImage src={selectedCustomer.profile_photo_url} />
                    <AvatarFallback>
                      <User className="w-6 h-6" />
                    </AvatarFallback>
                  </Avatar>
                  <div className="flex-1">
                    <div className="font-medium text-lg">{selectedCustomer.name}</div>
                    <div className="text-sm text-muted-foreground flex items-center gap-1">
                      <Phone className="w-3 h-3" />
                      {selectedCustomer.phone}
                    </div>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setShowCustomerPicker(true)}
                  >
                    Change
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setSelectedCustomer(null)}
                  >
                    <X className="w-4 h-4" />
                  </Button>
                </div>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  className="w-full h-16 text-lg"
                  onClick={() => setShowCustomerPicker(true)}
                >
                  <Plus className="w-5 h-5 mr-2" />
                  Select Customer
                </Button>
              )}
            </div>

            <div className="grid gap-6 md:grid-cols-2">
              <div className="space-y-2">
                <label className="text-sm font-medium">Loan Amount *</label>
                <Input
                  type="number"
                  placeholder="Enter loan amount"
                  value={form.loan_amount}
                  onChange={(e) => setForm({...form, loan_amount: e.target.value})}
                  required
                />
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium">Interest Rate (% per month) *</label>
                <Input
                  type="number"
                  step="0.01"
                  placeholder="2.5"
                  value={form.interest_rate_percent}
                  onChange={(e) => setForm({...form, interest_rate_percent: e.target.value})}
                  required
                />
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium">Start Date *</label>
                <Input
                  type="date"
                  value={form.start_date}
                  onChange={(e) => setForm({...form, start_date: e.target.value})}
                  required
                />
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium">Due Date *</label>
                <Input
                  type="date"
                  value={form.due_date}
                  onChange={(e) => setForm({...form, due_date: e.target.value})}
                  required
                />
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium">Loan Type *</label>
                <Select value={form.asset_type} onValueChange={(v) => setForm({...form, asset_type: v})}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="gold">Gold</SelectItem>
                    <SelectItem value="car">Vehicle</SelectItem>
                    <SelectItem value="property">Property</SelectItem>
                    <SelectItem value="other">Other</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium">Asset Value</label>
                <Input
                  type="number"
                  placeholder="Enter asset value"
                  value={form.asset_value}
                  onChange={(e) => setForm({...form, asset_value: e.target.value})}
                />
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium">Asset Description *</label>
              <Textarea
                placeholder="Describe the asset in detail..."
                value={form.asset_description}
                onChange={(e) => setForm({...form, asset_description: e.target.value})}
                rows={3}
                required
              />
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium">Asset Images * (At least one required)</label>
              <AssetImageUpload
                loanId={tempLoanId}
                images={assetImages}
                onImagesChange={handleAssetImagesChange}
                maxImages={10}
                disabled={false}
                isLoanActive={true}
              />
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium">Notes</label>
              <Textarea
                placeholder="Additional notes about this loan..."
                value={form.notes}
                onChange={(e) => setForm({...form, notes: e.target.value})}
                rows={2}
              />
            </div>

            <div className="flex justify-end gap-3 pt-4 border-t">
              <Button type="button" variant="outline" onClick={() => setShowForm(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={!canSave} className="min-w-32">
                {editingLoan ? 'Update Loan' : 'Create Loan'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Customer Picker Modal */}
      <CustomerPickerModal
        open={showCustomerPicker}
        onClose={() => setShowCustomerPicker(false)}
        onSelect={handleCustomerSelect}
        customers={customers || []}
        isEdit={!!editingLoan}
        currentCustomerId={selectedCustomer?.id}
        loanDisbursed={false}
      />

      {/* Loan Details Modal */}
      {showLoanDetails && (
        <Dialog open={!!showLoanDetails} onOpenChange={() => setShowLoanDetails(null)}>
          <DialogContent className="max-w-5xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-3">
                Loan Details - {showLoanDetails.id}
                {getStatusBadge(showLoanDetails.status)}
              </DialogTitle>
            </DialogHeader>
            
            <div className="space-y-6">
              {/* Customer Info */}
              <div className="flex items-center gap-4 p-6 bg-accent/30 rounded-lg">
                <Avatar className="w-16 h-16">
                  <AvatarImage src={showLoanDetails.customer?.profile_photo_url} />
                  <AvatarFallback>
                    <User className="w-8 h-8" />
                  </AvatarFallback>
                </Avatar>
                <div className="flex-1">
                  <h3 className="font-semibold text-xl">{showLoanDetails.customer?.name}</h3>
                  <div className="flex items-center gap-1 text-muted-foreground mt-1">
                    <Phone className="w-4 h-4" />
                    {showLoanDetails.customer?.primary_contact}
                  </div>
                </div>
                <Button variant="outline" size="sm">
                  View Customer Profile
                </Button>
              </div>

              {/* Loan Summary */}
              <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm text-muted-foreground">Loan Amount</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="text-2xl font-bold">${showLoanDetails.loan_amount.toLocaleString()}</div>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm text-muted-foreground">Remaining Principal</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="text-2xl font-bold">${showLoanDetails.remaining_principal.toLocaleString()}</div>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm text-muted-foreground">Interest Rate</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="text-2xl font-bold">{showLoanDetails.interest_rate_percent}%</div>
                    <div className="text-xs text-muted-foreground">per month</div>
                  </CardContent>
                </Card>
              </div>

              {/* Loan Details */}
              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
                <div className="space-y-1">
                  <div className="text-sm text-muted-foreground">Asset Type</div>
                  <div className="font-medium capitalize">{showLoanDetails.asset_type}</div>
                </div>
                <div className="space-y-1">
                  <div className="text-sm text-muted-foreground">Asset Value</div>
                  <div className="font-medium">${showLoanDetails.asset_value?.toLocaleString() || 'N/A'}</div>
                </div>
                <div className="space-y-1">
                  <div className="text-sm text-muted-foreground">Start Date</div>
                  <div className="font-medium">{formatDate(showLoanDetails.start_date)}</div>
                </div>
                <div className="space-y-1">
                  <div className="text-sm text-muted-foreground">Due Date</div>
                  <div className="font-medium">{formatDate(showLoanDetails.due_date)}</div>
                </div>
              </div>

              {/* Asset Description */}
              <div className="space-y-3">
                <h4 className="font-medium text-lg">Asset Description</h4>
                <div className="p-4 bg-accent/20 rounded-lg border">
                  {showLoanDetails.asset_description}
                </div>
              </div>

              {/* Asset Images Gallery - Using AssetImageUpload component in view mode */}
              {showLoanDetails.assets && showLoanDetails.assets.length > 0 && (
                <div className="space-y-3">
                  <h4 className="font-medium text-lg">
                    Asset Images ({showLoanDetails.assets.length})
                  </h4>
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                  {showLoanDetails.assets.map((asset, index) => (
                    <div key={asset.id || index} className="relative group">
                      <div className="aspect-square rounded-lg border-2 border-dashed border-border bg-muted/10 overflow-hidden">
                        <img
                          src={asset.url}
                          alt={asset.name || `Asset ${index + 1}`}
                          className="w-full h-full object-cover hover:scale-105 transition-transform duration-200"
                          onError={(e) => {
                            e.target.style.display = 'none';
                            e.target.nextElementSibling.style.display = 'flex';
                          }}
                        />
                        <div 
                          className="w-full h-full hidden items-center justify-center text-muted-foreground"
                          style={{display: 'none'}}
                        >
                          <div className="text-center">
                            <FileImage className="w-8 h-8 mx-auto mb-2" />
                            <div className="text-xs">Failed to load</div>
                          </div>
                        </div>
                      </div>
                      <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity duration-200 rounded-lg flex items-center justify-center">
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => window.open(asset.url, '_blank')}
                        >
                          <Eye className="w-4 h-4 mr-1" />
                          View Full
                        </Button>
                      </div>
                      <div className="absolute bottom-2 left-2 right-2">
                        <div className="bg-black/80 text-white text-xs px-2 py-1 rounded truncate">
                          {asset.name || `Asset ${index + 1}`}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
                </div>
              )}

              {/* Notes */}
              {showLoanDetails.notes && (
                <div className="space-y-3">
                  <h4 className="font-medium text-lg">Notes</h4>
                  <div className="p-4 bg-accent/20 rounded-lg border">
                    {showLoanDetails.notes}
                  </div>
                </div>
              )}

              {/* Action Buttons */}
              <div className="flex justify-end gap-3 pt-4 border-t">
                <Button variant="outline" onClick={() => setShowLoanDetails(null)}>
                  Close
                </Button>
                <Button variant="outline" onClick={() => {
                  editLoan(showLoanDetails)
                  setShowLoanDetails(null)
                }}>
                  <Edit className="w-4 h-4 mr-2" />
                  Edit Loan
                </Button>
                {showLoanDetails.status === 'active' && (
                  <Button onClick={() => {
                    setPaymentModal({ loan: showLoanDetails, amount: '' })
                    setShowLoanDetails(null)
                  }}>
                    <DollarSign className="w-4 h-4 mr-2" />
                    Record Payment
                  </Button>
                )}
              </div>
            </div>
          </DialogContent>
        </Dialog>
      )}

      {/* Payment Modal */}
      {paymentModal && (
        <Dialog open={!!paymentModal} onOpenChange={() => setPaymentModal(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Record Interest Payment</DialogTitle>
            </DialogHeader>
            
            <div className="space-y-4">
              <div className="p-4 bg-accent/20 rounded-lg">
                <div className="font-medium text-lg">{paymentModal.loan.customer?.name}</div>
                <div className="text-sm text-muted-foreground mt-1">
                  Loan: ${paymentModal.loan.loan_amount.toLocaleString()} @ {paymentModal.loan.interest_rate_percent}% per month
                </div>
                <div className="text-sm text-muted-foreground">
                  Remaining: ${paymentModal.loan.remaining_principal.toLocaleString()}
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium">Payment Amount *</label>
                <Input
                  type="number"
                  placeholder="Enter payment amount"
                  value={paymentModal.amount}
                  onChange={(e) => setPaymentModal({...paymentModal, amount: e.target.value})}
                />
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t">
                <Button variant="outline" onClick={() => setPaymentModal(null)}>
                  Cancel
                </Button>
                <Button 
                  onClick={recordPayment}
                  disabled={!paymentModal.amount || Number(paymentModal.amount) <= 0}
                >
                  Record Payment
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      )}

      {/* Confirm Delete */}
      <AlertDialog open={!!confirmDelete} onOpenChange={() => setConfirmDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Loan</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete the loan and all associated asset images. This action cannot be undone.
              Are you sure you want to proceed?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={deleteLoan} className="bg-destructive hover:bg-destructive/90">
              Delete Loan
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Confirm Close Loan */}
      <AlertDialog open={!!confirmClose} onOpenChange={() => setConfirmClose(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Close Loan</AlertDialogTitle>
            <AlertDialogDescription>
              This will mark the loan as closed and set the remaining principal to zero. Make sure all payments have been collected before closing.
              {confirmClose?.status === 'overdue' && (
                <div className="mt-3 p-3 bg-destructive/10 text-destructive rounded-lg text-sm flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0" />
                  <div>
                    <strong>Warning:</strong> This loan is currently overdue. Please confirm that all outstanding amounts have been settled before closing.
                  </div>
                </div>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={closeLoan}>
              Close Loan
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}