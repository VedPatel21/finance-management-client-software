import { useState, useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/integrations/supabase/client'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import { Search, User, Phone, CreditCard, AlertTriangle, Wallet, X, CheckCircle, Clock, UserCheck, Eye } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useAuth } from '@/hooks/useAuth'

interface Customer {
  id: string
  name: string
  phone: string
  alt_phone?: string
  id_proof_number?: string
  profile_photo_url?: string
  id_proof_url?: string
  notes?: string
  loan_count?: number
  active_loans?: number
  has_overdue_loans?: boolean
  created_at?: string
  fresh_photo_url?: string
  fresh_id_proof_url?: string
}

interface CustomerPickerModalProps {
  open: boolean
  onClose: () => void
  onSelect: (customer: Customer) => void
  customers: Customer[]
  isEdit?: boolean
  currentCustomerId?: string
  loanDisbursed?: boolean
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

export function CustomerPickerModal({ 
  open, 
  onClose, 
  onSelect, 
  customers,
  isEdit = false,
  currentCustomerId,
  loanDisbursed = false
}: CustomerPickerModalProps) {
  const [search, setSearch] = useState('')
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null)
  const { orgId } = useAuth()

  // Enhanced customers with fresh photo URLs and additional data
  const { data: enhancedCustomers = [], isLoading } = useQuery({
    queryKey: ['enhanced-customers-picker', customers.length, orgId],
    queryFn: async () => {
      if (!customers.length || !orgId) return []
      
      // Get overdue customer IDs
      const { data: overdueDues } = await supabase
        .from('dues')
        .select('loan_id')
        .eq('org_id', orgId)
        .eq('status', 'overdue')
        .eq('due_type', 'interest')
      
      const loanIds = Array.from(new Set((overdueDues || []).map((d: any) => d.loan_id).filter(Boolean)))
      let overdueCustomerIds = new Set<string>()
      
      if (loanIds.length > 0) {
        const { data: loans } = await supabase
          .from('loans')
          .select('id, customer_id')
          .in('id', loanIds)
        overdueCustomerIds = new Set<string>((loans || []).map((l: any) => l.customer_id))
      }

      // Get total borrowed amounts
      const { data: loans } = await supabase.from('loans').select('customer_id, loan_amount, status')
      const totalBorrowedMap: Record<string, number> = {}
      const activeLoanCountMap: Record<string, number> = {}
      const totalLoanCountMap: Record<string, number> = {}
      
      for (const l of loans || []) {
        if (!l.customer_id) continue
        totalBorrowedMap[l.customer_id] = (totalBorrowedMap[l.customer_id] || 0) + Number(l.loan_amount || 0)
        totalLoanCountMap[l.customer_id] = (totalLoanCountMap[l.customer_id] || 0) + 1
        if (l.status === 'active') {
          activeLoanCountMap[l.customer_id] = (activeLoanCountMap[l.customer_id] || 0) + 1
        }
      }

      // Get total interest paid
      const { data: payments } = await supabase
        .from('payments')
        .select('amount, loan_id, type')
        .eq('type', 'interest')

      const loanToCustomer = new Map((loans || []).map((l: any) => [l.id, l.customer_id]))
      const totalInterestPaidMap: Record<string, number> = {}
      for (const p of payments || []) {
        const cid = loanToCustomer.get(p.loan_id)
        if (!cid) continue
        totalInterestPaidMap[cid] = (totalInterestPaidMap[cid] || 0) + Number(p.amount || 0)
      }

      // Enhance customers with fresh URLs and additional data
      const enhancedCustomers = await Promise.all(
        customers.map(async (customer: any) => {
          const freshPhotoUrl = await getCustomerPhotoUrl(customer.id, orgId, customer.profile_photo_url)
          const freshIdProofUrl = await getCustomerIdProofUrl(customer.id, orgId, customer.id_proof_url)
          
          return {
            ...customer,
            fresh_photo_url: freshPhotoUrl,
            fresh_id_proof_url: freshIdProofUrl,
            loan_count: totalLoanCountMap[customer.id] || 0,
            active_loans: activeLoanCountMap[customer.id] || 0,
            has_overdue_loans: overdueCustomerIds.has(customer.id),
            total_borrowed: totalBorrowedMap[customer.id] || 0,
            total_interest_paid: totalInterestPaidMap[customer.id] || 0
          }
        })
      )
      
      return enhancedCustomers
    },
    enabled: customers.length > 0 && !!orgId && open,
    staleTime: 60 * 1000, // 1 minute
    cacheTime: 5 * 60 * 1000, // 5 minutes
  })

  const displayCustomers = enhancedCustomers.length > 0 ? enhancedCustomers : customers

  // Set current customer as selected when modal opens in edit mode
  useEffect(() => {
    if (isEdit && currentCustomerId && open) {
      const current = displayCustomers.find(c => c.id === currentCustomerId)
      setSelectedCustomer(current || null)
    } else if (!isEdit && open) {
      setSelectedCustomer(null)
    }
  }, [isEdit, currentCustomerId, displayCustomers, open])

  // Reset state when modal closes
  const handleClose = () => {
    setSearch('')
    setSelectedCustomer(null)
    onClose()
  }

  // Enhanced search functionality
  const searchCustomers = (customers: Customer[]) => {
    if (!search.trim()) return customers
    
    const searchTerm = search.toLowerCase().trim()
    return customers.filter(customer =>
      customer.name?.toLowerCase().includes(searchTerm) ||
      (customer.phone || '').includes(searchTerm) ||
      (customer.alt_phone || '').includes(searchTerm) ||
      (customer.id_proof_number || '').toLowerCase().includes(searchTerm)
    )
  }

  const filteredCustomers = searchCustomers(displayCustomers)

  const handleSelect = (customer: Customer) => {
    // Prevent customer change if loan is already disbursed
    if (isEdit && loanDisbursed && customer.id !== currentCustomerId) {
      return
    }
    
    setSelectedCustomer(customer)
  }

  const handleConfirmSelection = () => {
    if (selectedCustomer) {
      onSelect(selectedCustomer)
      handleClose()
    }
  }

  const getCustomerStatusBadge = (customer: Customer) => {
    if (customer.has_overdue_loans) {
      return (
        <Badge variant="destructive" className="text-[10px] px-1.5 py-0.5 font-medium">
          <AlertTriangle className="w-2.5 h-2.5 mr-0.5" />
          Overdue
        </Badge>
      )
    }
    if ((customer.active_loans || 0) > 0) {
      return (
        <Badge variant="secondary" className="text-[10px] px-1.5 py-0.5 font-medium bg-blue-100 text-blue-800 hover:bg-blue-200">
          <Wallet className="w-2.5 h-2.5 mr-0.5" />
          {customer.active_loans} Active
        </Badge>
      )
    }
    return (
      <Badge variant="outline" className="text-[10px] px-1.5 py-0.5 font-medium bg-green-50 text-green-700 border-green-200">
        <CheckCircle className="w-2.5 h-2.5 mr-0.5" />
        Available
      </Badge>
    )
  }

  const isCustomerSelectable = (customer: Customer) => {
    if (!isEdit) return true
    if (!loanDisbursed) return true
    return customer.id === currentCustomerId
  }

  const getTotalLoansText = (customer: Customer) => {
    const total = customer.loan_count || 0
    const active = customer.active_loans || 0
    if (total === 0) return 'No loans'
    if (active === 0) return `${total} completed`
    return `${total} total (${active} active)`
  }

  const formatCurrency = (amount: number) => `₹${amount.toLocaleString('en-IN')}`

  const getCustomerRisk = (customer: Customer) => {
    if (customer.has_overdue_loans) return { level: 'High', color: 'text-red-600', bg: 'bg-red-50' }
    if ((customer.active_loans || 0) > 2) return { level: 'Medium', color: 'text-yellow-600', bg: 'bg-yellow-50' }
    return { level: 'Low', color: 'text-green-600', bg: 'bg-green-50' }
  }

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="max-w-5xl h-[90vh] flex flex-col">
        <DialogHeader className="flex-shrink-0 pb-3 border-b">
          <div className="flex items-center justify-between">
            <div>
              <DialogTitle className="flex items-center gap-2 text-xl">
                <div className="w-8 h-8 bg-blue-100 rounded-full flex items-center justify-center">
                  <UserCheck className="w-4 h-4 text-blue-600" />
                </div>
                {isEdit ? 'Change Customer' : 'Select Customer'}
              </DialogTitle>
              <p className="text-xs text-muted-foreground mt-1">
                {isEdit && loanDisbursed 
                  ? 'Customer locked after disbursement'
                  : `Choose from ${displayCustomers.length} customers`
                }
              </p>
            </div>
            {isEdit && loanDisbursed && (
              <Badge variant="destructive" className="text-[10px] px-2 py-1">
                <AlertTriangle className="w-2.5 h-2.5 mr-1" />
                Locked
              </Badge>
            )}
          </div>
        </DialogHeader>
        
        <div className="flex-1 flex flex-col space-y-3 min-h-0">
          {/* Search Bar */}
          <div className="relative flex-shrink-0">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              placeholder="Search by name, phone, or ID..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-10 pr-10 h-9 text-sm border focus:border-blue-500"
              autoFocus
            />
            {search && (
              <button
                onClick={() => setSearch('')}
                className="absolute right-3 top-1/2 transform -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Results Header */}
          <div className="flex items-center justify-between text-xs text-muted-foreground flex-shrink-0 bg-gray-50 p-2 rounded">
            <span className="font-medium">
              {search 
                ? `Found ${filteredCustomers.length} matching "${search}"`
                : `${displayCustomers.length} customers available`
              }
            </span>
            {selectedCustomer && (
              <div className="flex items-center gap-1 text-blue-600 font-medium">
                <CheckCircle className="w-3 h-3" />
                <span>{selectedCustomer.name} selected</span>
              </div>
            )}
          </div>

          {/* Customer Grid - With Custom Scrollbar */}
          <div className="flex-1 overflow-hidden">
            <div 
              className="h-full overflow-y-auto pr-1"
              style={{
                scrollbarWidth: 'thin',
                scrollbarColor: '#cbd5e0 #f7fafc'
              }}
            >
              <style jsx>{`
                div::-webkit-scrollbar {
                  width: 6px;
                }
                div::-webkit-scrollbar-track {
                  background: #f7fafc;
                  border-radius: 3px;
                }
                div::-webkit-scrollbar-thumb {
                  background: #cbd5e0;
                  border-radius: 3px;
                }
                div::-webkit-scrollbar-thumb:hover {
                  background: #a0aec0;
                }
              `}</style>
              
              {isLoading ? (
                // Loading skeletons - Compact
                <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-3">
                  {Array.from({ length: 6 }).map((_, i) => (
                    <div key={i} className="bg-white rounded-lg border p-3 animate-pulse">
                      <div className="flex items-start gap-3">
                        <div className="w-12 h-12 bg-gray-200 rounded-full"></div>
                        <div className="flex-1 space-y-2">
                          <div className="h-3 bg-gray-200 rounded w-1/2"></div>
                          <div className="h-2 bg-gray-200 rounded w-3/4"></div>
                          <div className="h-2 bg-gray-200 rounded w-2/3"></div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : filteredCustomers.length === 0 ? (
                // Empty state - Compact
                <div className="text-center py-12">
                  <div className="w-16 h-16 mx-auto mb-4 bg-gray-100 rounded-full flex items-center justify-center">
                    <User className="w-8 h-8 text-gray-400" />
                  </div>
                  <h3 className="font-semibold text-lg mb-2 text-gray-700">No customers found</h3>
                  <p className="text-gray-500 mb-4 text-sm">
                    {search 
                      ? `No matches for "${search}"`
                      : 'No customers available'
                    }
                  </p>
                  {search && (
                    <Button variant="outline" onClick={() => setSearch('')} size="sm">
                      <X className="w-3 h-3 mr-1" />
                      Clear search
                    </Button>
                  )}
                </div>
              ) : (
                // Customer grid - Compact 3 columns
                <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-3 pb-3">
                  {filteredCustomers.map((customer: any) => {
                    const isSelectable = isCustomerSelectable(customer)
                    const isCurrentCustomer = customer.id === currentCustomerId
                    const isSelected = selectedCustomer?.id === customer.id
                    const risk = getCustomerRisk(customer)

                    return (
                      <Card 
                        key={customer.id} 
                        className={cn(
                          "group transition-all duration-200 cursor-pointer border hover:shadow-md",
                          isSelectable 
                            ? "hover:border-blue-300" 
                            : "opacity-50 cursor-not-allowed bg-gray-50",
                          isSelected && "ring-1 ring-blue-500 border-blue-400 shadow-md bg-blue-50",
                          isCurrentCustomer && !isSelected && "border-purple-200 bg-purple-25",
                          customer.has_overdue_loans && "border-red-200 bg-red-50"
                        )}
                        onClick={() => isSelectable && handleSelect(customer)}
                      >
                        <CardContent className="p-3">
                          <div className="flex items-start gap-3">
                            {/* Customer Photo - Smaller */}
                            <div className="relative">
                              <Avatar className={cn(
                                "w-12 h-12 border-2 shadow-sm",
                                isSelected && "border-blue-500",
                                customer.has_overdue_loans && "border-red-300"
                              )}>
                                <AvatarImage 
                                  src={customer.fresh_photo_url || '/placeholder.svg'} 
                                  alt={customer.name}
                                  className="object-cover"
                                />
                                <AvatarFallback className={cn(
                                  "text-sm font-semibold bg-gradient-to-br from-blue-100 to-blue-200",
                                  isSelected && "from-blue-200 to-blue-300",
                                  customer.has_overdue_loans && "from-red-100 to-red-200"
                                )}>
                                  {customer.name?.charAt(0)?.toUpperCase() || 'C'}
                                </AvatarFallback>
                              </Avatar>
                              {isSelected && (
                                <div className="absolute -top-1 -right-1 w-5 h-5 bg-blue-500 rounded-full flex items-center justify-center shadow-md">
                                  <CheckCircle className="w-3 h-3 text-white" fill="currentColor" />
                                </div>
                              )}
                              {customer.has_overdue_loans && !isSelected && (
                                <div className="absolute -top-0.5 -right-0.5 w-4 h-4 bg-red-500 rounded-full flex items-center justify-center">
                                  <AlertTriangle className="w-2 h-2 text-white" />
                                </div>
                              )}
                            </div>
                            
                            {/* Customer Details - Compact */}
                            <div className="flex-1 min-w-0 space-y-2">
                              {/* Header */}
                              <div className="space-y-1">
                                <div className="flex items-start justify-between gap-1">
                                  <h3 className="font-bold text-sm text-gray-900 truncate" title={customer.name}>
                                    {customer.name}
                                  </h3>
                                  <div className="flex flex-wrap gap-0.5">
                                    {getCustomerStatusBadge(customer)}
                                    {isCurrentCustomer && (
                                      <Badge variant="outline" className="text-[10px] px-1.5 py-0.5 bg-purple-50 text-purple-700 border-purple-200">
                                        <Clock className="w-2.5 h-2.5 mr-0.5" />
                                        Current
                                      </Badge>
                                    )}
                                  </div>
                                </div>
                                
                                {/* Risk Level - Smaller */}
                                <div className={cn("inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium", risk.bg, risk.color)}>
                                  <div className={cn("w-1.5 h-1.5 rounded-full", 
                                    risk.level === 'High' ? 'bg-red-500' : 
                                    risk.level === 'Medium' ? 'bg-yellow-500' : 'bg-green-500'
                                  )}></div>
                                  Risk: {risk.level}
                                </div>
                              </div>

                              {/* Contact Information - Compact */}
                              <div className="space-y-1">
                                <div className="flex items-center gap-1.5 text-xs">
                                  <Phone className="w-3 h-3 text-green-600 flex-shrink-0" />
                                  <span className="font-mono text-gray-900">{customer.phone}</span>
                                </div>
                                {customer.alt_phone && (
                                  <div className="flex items-center gap-1.5 text-xs">
                                    <Phone className="w-3 h-3 text-blue-600 flex-shrink-0" />
                                    <span className="font-mono text-gray-900">{customer.alt_phone}</span>
                                  </div>
                                )}
                                {customer.id_proof_number && (
                                  <div className="flex items-center gap-1.5 text-xs">
                                    <CreditCard className="w-3 h-3 text-purple-600 flex-shrink-0" />
                                    <span className="font-mono text-[10px] bg-gray-100 px-1.5 py-0.5 rounded truncate">
                                      {customer.id_proof_number}
                                    </span>
                                    {customer.fresh_id_proof_url && (
                                      <a 
                                        href={customer.fresh_id_proof_url} 
                                        target="_blank" 
                                        rel="noreferrer" 
                                        className="text-blue-600 hover:text-blue-700"
                                        onClick={(e) => e.stopPropagation()}
                                      >
                                        <Eye className="w-2.5 h-2.5" />
                                      </a>
                                    )}
                                  </div>
                                )}
                              </div>

                              {/* Financial Summary - Compact */}
                              <div className="bg-white border rounded p-2 space-y-1.5 shadow-sm">
                                <div className="grid grid-cols-2 gap-2 text-xs">
                                  <div>
                                    <div className="text-gray-600 font-medium text-[10px]">Borrowed</div>
                                    <div className="text-sm font-bold text-gray-900">
                                      {formatCurrency(customer.total_borrowed || 0)}
                                    </div>
                                  </div>
                                  <div>
                                    <div className="text-gray-600 font-medium text-[10px]">Interest</div>
                                    <div className="text-sm font-bold text-green-600">
                                      {formatCurrency(customer.total_interest_paid || 0)}
                                    </div>
                                  </div>
                                </div>
                                <div className="pt-1 border-t">
                                  <div className="flex items-center gap-1.5 text-xs text-gray-600">
                                    <Wallet className="w-3 h-3 text-orange-600" />
                                    <span>{getTotalLoansText(customer)}</span>
                                  </div>
                                </div>
                              </div>

                              {/* Notes Preview - Compact */}
                              {customer.notes && (
                                <div className="bg-yellow-50 border border-yellow-200 rounded p-1.5">
                                  <div className="text-[10px] text-yellow-700 font-medium mb-0.5">Notes:</div>
                                  <div className="text-[10px] text-yellow-800 line-clamp-1">
                                    {customer.notes.length > 50 
                                      ? `${customer.notes.substring(0, 50)}...`
                                      : customer.notes
                                    }
                                  </div>
                                </div>
                              )}

                              {/* Selection Button - Compact */}
                              <div className="pt-1">
                                {isSelected ? (
                                  <Button size="sm" className="w-full bg-blue-600 hover:bg-blue-700 text-white text-xs h-7">
                                    <CheckCircle className="w-3 h-3 mr-1" />
                                    Selected
                                  </Button>
                                ) : (
                                  <Button 
                                    variant="outline"
                                    size="sm"
                                    disabled={!isSelectable}
                                    className={cn(
                                      "w-full border transition-all text-xs h-7",
                                      isSelectable && "hover:bg-blue-600 hover:text-white hover:border-blue-600",
                                      !isSelectable && "bg-gray-100 text-gray-400"
                                    )}
                                  >
                                    {isSelectable ? 'Select' : 'Locked'}
                                  </Button>
                                )}
                              </div>
                            </div>
                          </div>
                        </CardContent>
                      </Card>
                    )
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Action Buttons - Compact */}
          <div className="flex items-center justify-between pt-3 border-t flex-shrink-0 bg-gray-50 -mx-6 px-4 -mb-6 pb-4">
            <div className="text-xs text-muted-foreground">
              {selectedCustomer ? (
                <div className="flex items-center gap-1.5">
                  <div className="w-1.5 h-1.5 bg-green-500 rounded-full animate-pulse"></div>
                  <span>
                    <strong>{selectedCustomer.name}</strong> selected
                    {selectedCustomer.total_borrowed ? ` • ${formatCurrency(selectedCustomer.total_borrowed)}` : ''}
                  </span>
                </div>
              ) : (
                <span>Select a customer to continue</span>
              )}
            </div>
            
            <div className="flex gap-2">
              <Button variant="outline" onClick={handleClose} size="sm" className="min-w-20">
                Cancel
              </Button>
              <Button 
                onClick={handleConfirmSelection}
                disabled={!selectedCustomer || (isEdit && loanDisbursed && selectedCustomer.id !== currentCustomerId)}
                className="min-w-24 bg-blue-600 hover:bg-blue-700 shadow-md"
                size="sm"
              >
                {isEdit ? 'Update' : 'Confirm'}
              </Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}