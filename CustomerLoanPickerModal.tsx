import { useState, useEffect, useMemo } from 'react'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import { Search, User, Phone, CreditCard, AlertTriangle, X, CheckCircle, Clock, DollarSign, FileText, Target } from 'lucide-react'
import { cn } from '@/lib/utils'

interface Loan {
  id: string
  loan_amount: number
  remaining_principal: number
  interest_rate_percent: number
  asset_type: string
  asset_description: string
  start_date: string
  due_date: string
  status: string
  created_at: string
  customer_id: string
}

interface Customer {
  id: string
  name: string
  primary_contact: string
  alt_contact?: string
  id_proof_number?: string
  profile_photo_url?: string
}

interface CustomerLoanPickerModalProps {
  open: boolean
  onClose: () => void
  onSelect: (customer: Customer, loan: Loan) => void
  customers: Customer[]
  loans: Loan[]
  currentCustomerId?: string
  currentLoanId?: string
}

const formatDate = (dateString: string) => {
  return new Date(dateString).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric'
  })
}

const formatCurrency = (amount: number) => {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount)
}

export function CustomerLoanPickerModal({ 
  open, 
  onClose, 
  onSelect, 
  customers,
  loans,
  currentCustomerId,
  currentLoanId
}: CustomerLoanPickerModalProps) {
  const [search, setSearch] = useState('')
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null)
  const [selectedLoan, setSelectedLoan] = useState<Loan | null>(null)

  // Create combined data structure: each row represents one customer-loan combination
  const customerLoanPairs = useMemo(() => {
    const pairs = []
    
    for (const customer of customers) {
      const customerLoans = loans.filter(loan => 
        loan.customer_id === customer.id && loan.status === 'active'
      )
      
      for (const loan of customerLoans) {
        const isOverdue = new Date(loan.due_date) < new Date()
        
        pairs.push({
          customer,
          loan,
          isOverdue,
          searchText: `${customer.name} ${customer.primary_contact} ${loan.id} ${loan.asset_type} ${loan.asset_description}`.toLowerCase()
        })
      }
    }
    
    return pairs.sort((a, b) => {
      // Sort by customer name first, then by loan amount (highest first)
      const nameCompare = a.customer.name.localeCompare(b.customer.name)
      if (nameCompare !== 0) return nameCompare
      return b.loan.loan_amount - a.loan.loan_amount
    })
  }, [customers, loans])

  // Filter based on search
  const filteredPairs = useMemo(() => {
    if (!search) return customerLoanPairs
    const searchLower = search.toLowerCase()
    return customerLoanPairs.filter(pair => 
      pair.searchText.includes(searchLower)
    )
  }, [customerLoanPairs, search])

  // Set current selection when modal opens
  useEffect(() => {
    if (open && currentCustomerId && currentLoanId) {
      const customer = customers.find(c => c.id === currentCustomerId)
      const loan = loans.find(l => l.id === currentLoanId)
      setSelectedCustomer(customer || null)
      setSelectedLoan(loan || null)
    } else if (open) {
      setSelectedCustomer(null)
      setSelectedLoan(null)
    }
  }, [open, currentCustomerId, currentLoanId, customers, loans])

  const handleClose = () => {
    setSearch('')
    setSelectedCustomer(null)
    setSelectedLoan(null)
    onClose()
  }

  const handleSelect = (customer: Customer, loan: Loan) => {
    setSelectedCustomer(customer)
    setSelectedLoan(loan)
  }

  const handleConfirm = () => {
    if (selectedCustomer && selectedLoan) {
      onSelect(selectedCustomer, selectedLoan)
      handleClose()
    }
  }

  const isSelected = (customerId: string, loanId: string) => {
    return selectedCustomer?.id === customerId && selectedLoan?.id === loanId
  }

  const isCurrent = (customerId: string, loanId: string) => {
    return currentCustomerId === customerId && currentLoanId === loanId
  }

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="max-w-4xl max-h-[90vh] flex flex-col">
        <DialogHeader className="flex-shrink-0">
          <DialogTitle className="flex items-center gap-2 text-xl">
            <Target className="w-5 h-5" />
            Select Customer & Loan for Note
          </DialogTitle>
          <p className="text-sm text-muted-foreground">
            Choose a customer and their specific loan to attach this note to
          </p>
        </DialogHeader>
        
        <div className="flex-1 flex flex-col space-y-4 min-h-0">
          {/* Search Bar */}
          <div className="relative flex-shrink-0">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              placeholder="Search by customer name, phone, loan ID, or asset type..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-10 pr-10"
              autoFocus
            />
            {search && (
              <button
                onClick={() => setSearch('')}
                className="absolute right-3 top-1/2 transform -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Results Summary */}
          <div className="flex-shrink-0 text-sm text-muted-foreground">
            Showing {filteredPairs.length} loans from {new Set(filteredPairs.map(p => p.customer.id)).size} customers
          </div>

          {/* Customer-Loan List */}
          <div className="flex-1 overflow-hidden">
            <div className="h-full overflow-y-auto space-y-2 pr-2">
              {filteredPairs.map(({ customer, loan, isOverdue }) => (
                <Card 
                  key={`${customer.id}-${loan.id}`}
                  className={cn(
                    "cursor-pointer transition-all duration-200 hover:shadow-md border-2",
                    isSelected(customer.id, loan.id) && "border-primary bg-primary/5 shadow-md",
                    isCurrent(customer.id, loan.id) && !isSelected(customer.id, loan.id) && "border-blue-200 bg-blue-50/50",
                    isOverdue && !isSelected(customer.id, loan.id) && "border-red-200 bg-red-50/50",
                    !isSelected(customer.id, loan.id) && !isCurrent(customer.id, loan.id) && !isOverdue && "border-border hover:border-primary/50"
                  )}
                  onClick={() => handleSelect(customer, loan)}
                >
                  <CardContent className="p-4">
                    <div className="flex items-start gap-4">
                      {/* Selection Indicator */}
                      <div className="flex-shrink-0 pt-1">
                        <div className={cn(
                          "w-5 h-5 rounded-full border-2 flex items-center justify-center transition-all",
                          isSelected(customer.id, loan.id) 
                            ? "bg-primary border-primary text-primary-foreground" 
                            : "border-muted-foreground"
                        )}>
                          {isSelected(customer.id, loan.id) && (
                            <CheckCircle className="w-3 h-3" fill="currentColor" />
                          )}
                        </div>
                      </div>

                      {/* Customer Avatar */}
                      <div className="flex-shrink-0">
                        <Avatar className="w-12 h-12">
                          <AvatarImage src={customer.profile_photo_url} />
                          <AvatarFallback>
                            <User className="w-6 h-6" />
                          </AvatarFallback>
                        </Avatar>
                      </div>
                      
                      {/* Main Content */}
                      <div className="flex-1 min-w-0">
                        {/* Customer Name and Status */}
                        <div className="flex items-center gap-2 mb-1">
                          <h3 className="font-semibold text-base">{customer.name}</h3>
                          {isCurrent(customer.id, loan.id) && (
                            <Badge variant="outline" className="text-xs">
                              <Clock className="w-3 h-3 mr-1" />
                              Current
                            </Badge>
                          )}
                          {isOverdue && (
                            <Badge variant="destructive" className="text-xs">
                              <AlertTriangle className="w-3 h-3 mr-1" />
                              Overdue
                            </Badge>
                          )}
                        </div>
                        
                        {/* Contact Info */}
                        <div className="flex items-center gap-1 mb-3 text-sm text-muted-foreground">
                          <Phone className="w-3 h-3" />
                          <span>{customer.primary_contact}</span>
                        </div>
                        
                        {/* Loan Details Grid */}
                        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-3">
                          <div>
                            <div className="text-xs text-muted-foreground mb-1">Loan ID</div>
                            <div className="font-mono text-sm font-medium">#{loan.id}</div>
                          </div>
                          <div>
                            <div className="text-xs text-muted-foreground mb-1">Amount</div>
                            <div className="font-semibold text-sm">{formatCurrency(loan.loan_amount)}</div>
                          </div>
                          <div>
                            <div className="text-xs text-muted-foreground mb-1">Remaining</div>
                            <div className="font-semibold text-sm text-red-600">
                              {formatCurrency(loan.remaining_principal)}
                            </div>
                          </div>
                          <div>
                            <div className="text-xs text-muted-foreground mb-1">Due Date</div>
                            <div className={cn(
                              "font-semibold text-sm",
                              isOverdue && "text-red-600"
                            )}>
                              {formatDate(loan.due_date)}
                            </div>
                          </div>
                        </div>
                        
                        {/* Asset Information */}
                        <div className="flex items-center gap-2 text-sm">
                          <CreditCard className="w-4 h-4 text-muted-foreground flex-shrink-0" />
                          <span className="font-medium capitalize">{loan.asset_type}</span>
                          <span className="text-muted-foreground">•</span>
                          <span className="text-muted-foreground truncate">
                            {loan.asset_description}
                          </span>
                        </div>
                      </div>
                      
                      {/* Selection Button */}
                      <div className="flex-shrink-0">
                        {isSelected(customer.id, loan.id) ? (
                          <Badge className="bg-primary text-primary-foreground">
                            <CheckCircle className="w-3 h-3 mr-1" />
                            Selected
                          </Badge>
                        ) : (
                          <Button size="sm" variant="outline" className="text-xs">
                            Select
                          </Button>
                        )}
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))}
              
              {filteredPairs.length === 0 && (
                <div className="text-center py-16">
                  <Target className="w-16 h-16 mx-auto mb-4 text-muted-foreground opacity-50" />
                  <h3 className="text-lg font-medium mb-2">No active loans found</h3>
                  <p className="text-muted-foreground mb-4">
                    {customerLoanPairs.length === 0 
                      ? "No customers currently have active loans."
                      : "No loans match your search criteria."
                    }
                  </p>
                  {search && (
                    <Button variant="outline" size="sm" onClick={() => setSearch('')}>
                      Clear search
                    </Button>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Selected Summary & Actions */}
          <div className="flex-shrink-0 pt-4 border-t">
            {selectedCustomer && selectedLoan && (
              <div className="mb-4 p-3 bg-primary/5 border border-primary/20 rounded-lg">
                <div className="flex items-center gap-2 mb-2">
                  <CheckCircle className="w-4 h-4 text-primary" />
                  <span className="font-medium text-sm">Selected:</span>
                </div>
                <div className="text-sm">
                  <span className="font-medium">{selectedCustomer.name}</span>
                  <span className="text-muted-foreground mx-2">•</span>
                  <span className="font-medium">Loan #{selectedLoan.id}</span>
                  <span className="text-muted-foreground mx-2">•</span>
                  <span>{formatCurrency(selectedLoan.loan_amount)}</span>
                </div>
              </div>
            )}
            
            <div className="flex items-center justify-end gap-2">
              <Button variant="outline" onClick={handleClose}>
                Cancel
              </Button>
              <Button 
                onClick={handleConfirm}
                disabled={!selectedCustomer || !selectedLoan}
                className="min-w-32"
              >
                Create Note
              </Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}