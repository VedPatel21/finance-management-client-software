import { useState } from 'react'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Badge } from '@/components/ui/badge'
import { Textarea } from '@/components/ui/textarea'
import { useToast } from '@/hooks/use-toast'
import { CalendarDays, DollarSign, AlertTriangle, CheckCircle, Clock, X } from 'lucide-react'
import { cn } from '@/lib/utils'

interface Loan {
  id: string
  customer_name: string
  loan_amount: number
  interest_rate: number
  due_date: string
  status: 'Active' | 'Overdue' | 'Closed'
  outstanding_balance?: number
  overdue_days?: number
}

// Mark Interest Paid Component
interface MarkInterestPaidProps {
  open: boolean
  onClose: () => void
  loan: Loan
  onSuccess: () => void
}

export function MarkInterestPaidModal({ open, onClose, loan, onSuccess }: MarkInterestPaidProps) {
  const { toast } = useToast()
  const [period, setPeriod] = useState('')
  const [amount, setAmount] = useState('')
  const [paymentDate, setPaymentDate] = useState(new Date().toISOString().split('T')[0])
  const [notes, setNotes] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const interestPeriods = [
    { value: 'monthly', label: 'Monthly Interest', amount: (loan.loan_amount * loan.interest_rate / 100 / 12).toFixed(2) },
    { value: 'quarterly', label: 'Quarterly Interest', amount: (loan.loan_amount * loan.interest_rate / 100 / 4).toFixed(2) },
    { value: 'half-yearly', label: 'Half-yearly Interest', amount: (loan.loan_amount * loan.interest_rate / 100 / 2).toFixed(2) },
    { value: 'yearly', label: 'Yearly Interest', amount: (loan.loan_amount * loan.interest_rate / 100).toFixed(2) },
    { value: 'custom', label: 'Custom Amount', amount: '0.00' }
  ]

  const handlePeriodChange = (value: string) => {
    setPeriod(value)
    const selectedPeriod = interestPeriods.find(p => p.value === value)
    if (selectedPeriod && value !== 'custom') {
      setAmount(selectedPeriod.amount)
    } else if (value === 'custom') {
      setAmount('')
    }
  }

  const handleSubmit = async () => {
    if (!period || !amount || parseFloat(amount) <= 0) {
      toast({
        title: 'Invalid input',
        description: 'Please select a period and enter a valid amount',
        variant: 'destructive'
      })
      return
    }

    setSubmitting(true)
    try {
      // Simulate API call
      await new Promise(resolve => setTimeout(resolve, 1000))
      
      toast({
        title: 'Interest payment recorded',
        description: `₹${amount} interest payment recorded for ${loan.customer_name}`
      })
      
      onSuccess()
      onClose()
      resetForm()
    } catch (error) {
      toast({
        title: 'Failed to record payment',
        description: 'Please try again',
        variant: 'destructive'
      })
    } finally {
      setSubmitting(false)
    }
  }

  const resetForm = () => {
    setPeriod('')
    setAmount('')
    setPaymentDate(new Date().toISOString().split('T')[0])
    setNotes('')
  }

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <DollarSign className="w-5 h-5" />
            Mark Interest Paid
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          {/* Loan Info */}
          <div className="bg-muted/50 p-3 rounded-lg space-y-1">
            <div className="font-medium">{loan.customer_name}</div>
            <div className="text-sm text-muted-foreground">
              Loan Amount: ₹{loan.loan_amount.toLocaleString()}
            </div>
            <div className="text-sm text-muted-foreground">
              Interest Rate: {loan.interest_rate}% per annum
            </div>
          </div>

          {/* Payment Period Selection */}
          <div className="space-y-2">
            <Label>Interest Period</Label>
            <Select value={period} onValueChange={handlePeriodChange}>
              <SelectTrigger>
                <SelectValue placeholder="Select interest period" />
              </SelectTrigger>
              <SelectContent>
                {interestPeriods.map((p) => (
                  <SelectItem key={p.value} value={p.value}>
                    <div className="flex justify-between items-center w-full">
                      <span>{p.label}</span>
                      {p.value !== 'custom' && (
                        <span className="text-muted-foreground ml-2">₹{p.amount}</span>
                      )}
                    </div>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Amount */}
          <div className="space-y-2">
            <Label>Amount</Label>
            <Input
              type="number"
              step="0.01"
              min="0"
              placeholder="Enter amount"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              disabled={period && period !== 'custom'}
            />
          </div>

          {/* Payment Date */}
          <div className="space-y-2">
            <Label>Payment Date</Label>
            <Input
              type="date"
              value={paymentDate}
              onChange={(e) => setPaymentDate(e.target.value)}
            />
          </div>

          {/* Notes */}
          <div className="space-y-2">
            <Label>Notes (Optional)</Label>
            <Textarea
              placeholder="Add any notes about this payment..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={2}
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button onClick={handleSubmit} disabled={submitting}>
            {submitting ? 'Recording...' : 'Record Payment'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// Mark Loan Closed Component
interface MarkLoanClosedProps {
  open: boolean
  onClose: () => void
  loan: Loan
  onSuccess: () => void
}

export function MarkLoanClosedModal({ open, onClose, loan, onSuccess }: MarkLoanClosedProps) {
  const { toast } = useToast()
  const [closureReason, setClosureReason] = useState('')
  const [finalPayment, setFinalPayment] = useState('')
  const [closureDate, setClosureDate] = useState(new Date().toISOString().split('T')[0])
  const [notes, setNotes] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const closureReasons = [
    { value: 'full-payment', label: 'Full Payment Received' },
    { value: 'early-closure', label: 'Early Closure' },
    { value: 'settlement', label: 'Settlement' },
    { value: 'writeoff', label: 'Write-off' },
    { value: 'other', label: 'Other' }
  ]

  const isOverdue = loan.status === 'Overdue'
  const outstandingBalance = loan.outstanding_balance || loan.loan_amount

  const handleSubmit = async () => {
    if (!closureReason) {
      toast({
        title: 'Missing information',
        description: 'Please select a closure reason',
        variant: 'destructive'
      })
      return
    }

    setSubmitting(true)
    try {
      // Simulate API call
      await new Promise(resolve => setTimeout(resolve, 1500))
      
      toast({
        title: 'Loan closed successfully',
        description: `Loan for ${loan.customer_name} has been marked as closed`
      })
      
      onSuccess()
      onClose()
      resetForm()
    } catch (error) {
      toast({
        title: 'Failed to close loan',
        description: 'Please try again',
        variant: 'destructive'
      })
    } finally {
      setSubmitting(false)
    }
  }

  const resetForm = () => {
    setClosureReason('')
    setFinalPayment('')
    setClosureDate(new Date().toISOString().split('T')[0])
    setNotes('')
  }

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CheckCircle className="w-5 h-5" />
            Close Loan
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          {/* Loan Info & Warnings */}
          <div className="space-y-3">
            <div className="bg-muted/50 p-3 rounded-lg space-y-1">
              <div className="font-medium">{loan.customer_name}</div>
              <div className="text-sm text-muted-foreground">
                Loan Amount: ₹{loan.loan_amount.toLocaleString()}
              </div>
              <div className="text-sm text-muted-foreground">
                Outstanding: ₹{outstandingBalance.toLocaleString()}
              </div>
              <div className="flex items-center gap-2">
                <Badge variant={loan.status === 'Active' ? 'default' : 'destructive'}>
                  {loan.status}
                </Badge>
                {isOverdue && loan.overdue_days && (
                  <Badge variant="destructive">
                    {loan.overdue_days} days overdue
                  </Badge>
                )}
              </div>
            </div>

            {/* Overdue Warning */}
            {isOverdue && (
              <div className="bg-destructive/10 border border-destructive/20 p-3 rounded-lg">
                <div className="flex items-center gap-2 text-destructive font-medium mb-1">
                  <AlertTriangle className="w-4 h-4" />
                  Overdue Loan Warning
                </div>
                <p className="text-sm text-destructive/80">
                  This loan is {loan.overdue_days} days overdue. Please ensure all outstanding amounts are collected before closure.
                </p>
              </div>
            )}

            {/* Outstanding Balance Warning */}
            {outstandingBalance > 0 && (
              <div className="bg-amber-50 border border-amber-200 p-3 rounded-lg">
                <div className="flex items-center gap-2 text-amber-700 font-medium mb-1">
                  <AlertTriangle className="w-4 h-4" />
                  Outstanding Balance
                </div>
                <p className="text-sm text-amber-700">
                  ₹{outstandingBalance.toLocaleString()} is still outstanding on this loan.
                </p>
              </div>
            )}
          </div>

          {/* Closure Reason */}
          <div className="space-y-2">
            <Label>Closure Reason *</Label>
            <Select value={closureReason} onValueChange={setClosureReason}>
              <SelectTrigger>
                <SelectValue placeholder="Select closure reason" />
              </SelectTrigger>
              <SelectContent>
                {closureReasons.map((reason) => (
                  <SelectItem key={reason.value} value={reason.value}>
                    {reason.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Final Payment */}
          <div className="space-y-2">
            <Label>Final Payment Amount</Label>
            <Input
              type="number"
              step="0.01"
              min="0"
              placeholder="Enter final payment amount"
              value={finalPayment}
              onChange={(e) => setFinalPayment(e.target.value)}
            />
            <div className="text-xs text-muted-foreground">
              Leave empty if no final payment was made
            </div>
          </div>

          {/* Closure Date */}
          <div className="space-y-2">
            <Label>Closure Date</Label>
            <Input
              type="date"
              value={closureDate}
              onChange={(e) => setClosureDate(e.target.value)}
            />
          </div>

          {/* Notes */}
          <div className="space-y-2">
            <Label>Closure Notes</Label>
            <Textarea
              placeholder="Add any notes about this loan closure..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={3}
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button 
            onClick={handleSubmit} 
            disabled={submitting}
            variant={isOverdue ? "destructive" : "default"}
          >
            {submitting ? 'Closing Loan...' : 'Close Loan'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// Quick Action Buttons Component
interface QuickActionButtonsProps {
  loan: Loan
  onMarkInterestPaid: () => void
  onMarkLoanClosed: () => void
  className?: string
}

export function QuickActionButtons({ 
  loan, 
  onMarkInterestPaid, 
  onMarkLoanClosed, 
  className 
}: QuickActionButtonsProps) {
  const canMarkInterestPaid = loan.status === 'Active' || loan.status === 'Overdue'
  const canCloseLoan = loan.status === 'Active' || loan.status === 'Overdue'

  return (
    <div className={cn("flex items-center gap-2", className)}>
      {canMarkInterestPaid && (
        <Button
          size="sm"
          variant="outline"
          onClick={onMarkInterestPaid}
          className="text-xs"
        >
          <DollarSign className="w-3 h-3 mr-1" />
          Interest
        </Button>
      )}
      
      {canCloseLoan && (
        <Button
          size="sm"
          variant="outline"
          onClick={onMarkLoanClosed}
          className="text-xs"
        >
          <CheckCircle className="w-3 h-3 mr-1" />
          Close
        </Button>
      )}
      
      {loan.status === 'Overdue' && (
        <Badge variant="destructive" className="text-xs">
          <Clock className="w-3 h-3 mr-1" />
          Overdue
        </Badge>
      )}
    </div>
  )
}