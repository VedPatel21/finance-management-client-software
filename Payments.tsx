import React, { useState, useMemo, useEffect } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/integrations/supabase/client'
import { useToast } from '@/hooks/use-toast'
import { useAuth } from '@/hooks/useAuth'
import { Search, Plus, Edit2, Trash2, Check, Calendar, Filter, DollarSign, AlertTriangle, TrendingUp, Clock, History, X, CheckCircle, XCircle, Info, AlertCircle, User, Eye, Phone, CreditCard } from 'lucide-react'

const MortgagePaymentSystem = () => {
  const { toast } = useToast()
  const qc = useQueryClient()
  const { orgId } = useAuth()

  // State declarations
  const [searchTerm, setSearchTerm] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [selectedLoans, setSelectedLoans] = useState(new Set())
  const [showInterestHistory, setShowInterestHistory] = useState(false)
  const [selectedLoanForHistory, setSelectedLoanForHistory] = useState(null)
  const [showMissingPayments, setShowMissingPayments] = useState(false)
  const [selectedLoanForMissing, setSelectedLoanForMissing] = useState(null)
  const [showCustomerProfile, setShowCustomerProfile] = useState(false)
  const [selectedCustomerProfile, setSelectedCustomerProfile] = useState(null)
  const [showLoanDetailsModal, setShowLoanDetailsModal] = useState(false)
  const [selectedLoanDetails, setSelectedLoanDetails] = useState(null)

  // Helper function to get month-year key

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

  const handleViewCustomerProfile = (customer) => {
  setSelectedCustomerProfile(customer)
  setShowCustomerProfile(true)
}

  const handleViewLoanDetails = (loan) => {
    setSelectedLoanDetails(loan)
    setShowLoanDetailsModal(true)
  }

  const getMonthYearKey = (date) => {
    const d = new Date(date)
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
  }

  // Helper function to add months to a date
  const addMonths = (date, months) => {
    const result = new Date(date)
    result.setMonth(result.getMonth() + months)
    return result
  }

  // Generate expected payment months for a loan
  const generateExpectedPayments = (startDate, currentDate) => {
    const expected = []
    const start = new Date(startDate)
    const current = new Date(currentDate)
    
    let paymentDate = new Date(start)
    
    while (paymentDate <= current) {
      expected.push({
        monthYear: getMonthYearKey(paymentDate),
        dueDate: new Date(paymentDate).toISOString().split('T')[0],
        displayMonth: paymentDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
      })
      paymentDate = addMonths(paymentDate, 1)
    }
    
    return expected
  }

// Fetch loans with customer data and calculate interest details
const { data: loans = [], isLoading: loansLoading, error: loansError } = useQuery({
  queryKey: ['mortgage-loans', orgId],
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

    // Add signed photo URL to each customer
    const loansWithPhoto = await Promise.all(
      (data || []).map(async loan => {
        if (loan.customer) {
          loan.customer.fresh_photo_url = await getCustomerPhotoUrl(loan.customer.id, orgId, loan.customer.profile_photo_url)
        }
        return loan
      })
    )
    return loansWithPhoto
  },
  enabled: !!orgId
})

  // Fetch interest payment history
  const { data: interestHistory = [], isLoading: historyLoading } = useQuery({
    queryKey: ['interest-history', orgId],
    queryFn: async () => {
      if (!orgId) return []
      const { data, error } = await supabase
        .from('payments')
        .select(`
          *,
          loan:loans!inner(
            id,
            customer_id,
            customers!inner(name)
          )
        `)
        .eq('org_id', orgId)
        .eq('type', 'interest')
        .order('payment_date', { ascending: false })
      
      if (error) throw error
      
      return (data || []).map(payment => ({
        ...payment,
        customer_name: payment.loan?.customers?.name || 'Unknown',
        monthYear: getMonthYearKey(payment.payment_date)
      }))
    },
    enabled: !!orgId
  })

  // Process loans with payment analysis
  const processedLoans = useMemo(() => {
    if (!loans.length || historyLoading) return []

    const currentDate = new Date()
    const currentMonthYear = getMonthYearKey(currentDate)

    return loans.map(loan => {
      // Use monthly_interest from DB, fallback to 0 if missing
      const monthlyInterest = Number(loan.monthly_interest) || 0
      const expectedPayments = generateExpectedPayments(loan.start_date, currentDate)
      const loanPayments = interestHistory.filter(payment => payment.loan_id === loan.id)
      
      // Create payment status map
      const paymentStatusMap = {}
      loanPayments.forEach(payment => {
        paymentStatusMap[payment.monthYear] = payment
      })

      // Find missing payments
      const missingPayments = expectedPayments.filter(expected => 
        !paymentStatusMap[expected.monthYear]
      )

      // Check if current month is paid
      const currentMonthPaid = paymentStatusMap[currentMonthYear] !== undefined

      // Calculate overdue information
      const unpaidMonths = missingPayments.length
      const totalOverdueInterest = unpaidMonths * monthlyInterest

      // Determine status
      let status = loan.status
      if (missingPayments.length > 0 && !currentMonthPaid) {
        status = 'overdue'
      } else if (missingPayments.length === 0 && currentMonthPaid) {
        status = 'current'
      } else if (loan.status === 'active' && currentMonthPaid) {
        status = 'current'
      }

      return {
        ...loan,
        monthly_interest: monthlyInterest,
        expected_payments: expectedPayments,
        paid_payments: loanPayments,
        missing_payments: missingPayments,
        current_month_paid: currentMonthPaid,
        unpaid_months: unpaidMonths,
        total_overdue_interest: totalOverdueInterest,
        status: status,
        current_balance: loan.remaining_principal || loan.loan_amount,
        payment_status_map: paymentStatusMap
      }
    })
  }, [loans, interestHistory, historyLoading])

  // Realtime subscriptions
  useEffect(() => {
    if (!orgId) return

    const channel = supabase
      .channel('mortgage-payments-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'loans' }, () => {
        qc.invalidateQueries({ queryKey: ['mortgage-loans', orgId] })
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'payments' }, () => {
        qc.invalidateQueries({ queryKey: ['interest-history', orgId] })
      })
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [qc, orgId])

  // Mark interest as paid mutation
  const markInterestPaid = useMutation({
    mutationFn: async (loanId) => {
      const loan = processedLoans.find(l => l.id === loanId)
      if (!loan) throw new Error('Loan not found')

      const currentDate = new Date()
      const currentMonthYear = getMonthYearKey(currentDate)

      // Check if current month is already paid
      if (loan.current_month_paid) {
        throw new Error('Interest for current month has already been paid')
      }

      const today = new Date().toISOString().split('T')[0]

      // Create payment record for current month
      const { error: paymentError } = await supabase
        .from('payments')
        .insert({
          loan_id: loanId,
          amount: loan.monthly_interest,
          type: 'interest',
          payment_date: today,
          payment_method: 'Manual Entry',
          status: 'completed',
          org_id: orgId,
          notes: `Interest payment for ${currentDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}`
        })

      if (paymentError) throw paymentError

      return { loan, amount: loan.monthly_interest }
    },
    onSuccess: (data) => {
      toast({
        title: 'Payment Recorded',
        description: `Current month interest of ₹${data.amount.toFixed(2)} recorded for ${data.loan.customer.name}`
      })
      qc.invalidateQueries({ queryKey: ['mortgage-loans', orgId] })
      qc.invalidateQueries({ queryKey: ['interest-history', orgId] })
    },
    onError: (error) => {
      toast({
        title: 'Error',
        description: error.message,
        variant: 'destructive'
      })
    }
  })

  // Mark missing payment as paid
  const markMissingPaymentPaid = useMutation({
    mutationFn: async ({ loanId, monthYear, dueDate }) => {
      const loan = processedLoans.find(l => l.id === loanId)
      if (!loan) throw new Error('Loan not found')

      // Check if payment already exists for this month
      const existingPayment = loan.payment_status_map[monthYear]
      if (existingPayment) {
        throw new Error('Payment for this month already exists')
      }

      // Create payment record for the specific month
      const { error: paymentError } = await supabase
        .from('payments')
        .insert({
          loan_id: loanId,
          amount: loan.monthly_interest,
          type: 'interest',
          payment_date: dueDate,
          payment_method: 'Manual Entry - Backdated',
          status: 'completed',
          org_id: orgId,
          notes: `Backdated interest payment for ${new Date(dueDate).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}`
        })

      if (paymentError) throw paymentError

      return { loan, monthYear, amount: loan.monthly_interest }
    },
    onSuccess: (data) => {
      toast({
        title: 'Missing Payment Recorded',
        description: `Interest payment of ₹${data.amount.toFixed(2)} recorded for ${data.monthYear}`
      })
      qc.invalidateQueries({ queryKey: ['mortgage-loans', orgId] })
      qc.invalidateQueries({ queryKey: ['interest-history', orgId] })
      // Do NOT close modal or reset selected loan here!
    },
    onError: (error) => {
      toast({
        title: 'Error',
        description: error.message,
        variant: 'destructive'
      })
    }
  })

  // Calculate dashboard stats
  const dashboardStats = useMemo(() => {
    const activeLoans = processedLoans.filter(loan => loan.status === 'active' || loan.status === 'current').length
    const overdueLoans = processedLoans.filter(loan => loan.status === 'overdue').length
    const currentLoans = processedLoans.filter(loan => loan.status === 'current').length
    const totalOverdueAmount = processedLoans.reduce((sum, loan) => sum + (loan.total_overdue_interest || 0), 0)
    const totalActiveAmount = processedLoans.reduce((sum, loan) => sum + (loan.current_balance || 0), 0)
    const monthlyInterestDue = processedLoans.reduce((sum, loan) => {
      if (!loan.current_month_paid && (loan.status === 'active' || loan.status === 'overdue')) {
        return sum + loan.monthly_interest
      }
      return sum
    }, 0)

    return {
      activeLoans,
      overdueLoans,
      currentLoans,
      totalOverdueAmount,
      totalActiveAmount,
      monthlyInterestDue
    }
  }, [processedLoans])

  // Filter loans based on search and status
  const filteredLoans = useMemo(() => {
    return processedLoans.filter(loan => {
      const matchesSearch = loan.customer?.name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                           loan.id.toLowerCase().includes(searchTerm.toLowerCase())
      const matchesStatus = statusFilter === '' || loan.status === statusFilter
      return matchesSearch && matchesStatus
    })
  }, [processedLoans, searchTerm, statusFilter])

  const getStatusColor = (status) => {
    switch (status) {
      case 'active': return 'text-blue-600 bg-blue-50'
      case 'current': return 'text-green-600 bg-green-50'
      case 'overdue': return 'text-red-600 bg-red-50'
      case 'completed': return 'text-gray-600 bg-gray-50'
      case 'closed': return 'text-gray-600 bg-gray-50'
      default: return 'text-gray-600 bg-gray-50'
    }
  }

  const getStatusText = (loan) => {
    if (loan.current_month_paid && loan.missing_payments.length === 0) {
      return 'Current'
    } else if (loan.current_month_paid && loan.missing_payments.length > 0) {
      return 'Partial'
    } else if (!loan.current_month_paid && loan.missing_payments.length > 0) {
      return 'Overdue'
    } else if (!loan.current_month_paid && loan.missing_payments.length === 0) {
      return 'Due'
    }
    return loan.status
  }

  const handleMarkPaid = (loanId) => {
    const loan = processedLoans.find(l => l.id === loanId)
    if (loan?.current_month_paid) {
      toast({
        title: 'Already Paid',
        description: 'Interest for current month has already been paid',
        variant: 'destructive'
      })
      return
    }
    markInterestPaid.mutate(loanId)
  }

  const handleBulkMarkPaid = () => {
    selectedLoans.forEach(loanId => {
      const loan = processedLoans.find(l => l.id === loanId)
      if (!loan?.current_month_paid) {
        markInterestPaid.mutate(loanId)
      }
    })
    setSelectedLoans(new Set())
  }

  const toggleSelectLoan = (loanId) => {
    const newSelected = new Set(selectedLoans)
    if (newSelected.has(loanId)) {
      newSelected.delete(loanId)
    } else {
      newSelected.add(loanId)
    }
    setSelectedLoans(newSelected)
  }

  const viewInterestHistory = (loan) => {
    setSelectedLoanForHistory(loan)
    setShowInterestHistory(true)
  }

  const viewMissingPayments = (loan) => {
    setSelectedLoanForMissing(loan)
    setShowMissingPayments(true)
  }

  if (loansLoading || historyLoading) {
    return (
      <div className="min-h-screen bg-gray-50 p-6">
        <div className="max-w-7xl mx-auto">
          <div className="animate-pulse space-y-6">
            <div className="h-8 bg-gray-200 rounded w-1/3"></div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-6">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="h-24 bg-gray-200 rounded-lg"></div>
              ))}
            </div>
            <div className="h-96 bg-gray-200 rounded-lg"></div>
          </div>
        </div>
      </div>
    )
  }

  if (loansError) {
    return (
      <div className="min-h-screen bg-gray-50 p-6 flex items-center justify-center">
        <div className="text-center">
          <AlertTriangle className="h-12 w-12 text-red-500 mx-auto mb-4" />
          <h2 className="text-xl font-semibold text-gray-900 mb-2">Error Loading Loans</h2>
          <p className="text-gray-600 mb-4">{loansError.message}</p>
          <button 
            onClick={() => qc.invalidateQueries({ queryKey: ['mortgage-loans', orgId] })}
            className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700"
          >
            Retry
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gray-50 p-6">
      <div className="max-w-7xl mx-auto">
        {/* Header */}
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-gray-900 mb-2">Mortgage Payment Management</h1>
          <p className="text-gray-600">Track monthly interest payments with comprehensive payment history analysis</p>
        </div>

        {/* Dashboard Stats */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-6 mb-8">
          <div className="bg-white rounded-lg shadow-sm p-6 border border-gray-200">
            <div className="flex items-center">
              <div className="p-2 bg-green-100 rounded-lg">
                <CheckCircle className="h-6 w-6 text-green-600" />
              </div>
              <div className="ml-4">
                <p className="text-sm font-medium text-gray-600">Current</p>
                <p className="text-2xl font-bold text-gray-900">{dashboardStats.currentLoans}</p>
              </div>
            </div>
          </div>

          <div className="bg-white rounded-lg shadow-sm p-6 border border-gray-200">
            <div className="flex items-center">
              <div className="p-2 bg-blue-100 rounded-lg">
                <Clock className="h-6 w-6 text-blue-600" />
              </div>
              <div className="ml-4">
                <p className="text-sm font-medium text-gray-600">Active</p>
                <p className="text-2xl font-bold text-gray-900">{dashboardStats.activeLoans}</p>
              </div>
            </div>
          </div>

          <div className="bg-white rounded-lg shadow-sm p-6 border border-gray-200">
            <div className="flex items-center">
              <div className="p-2 bg-red-100 rounded-lg">
                <XCircle className="h-6 w-6 text-red-600" />
              </div>
              <div className="ml-4">
                <p className="text-sm font-medium text-gray-600">Overdue</p>
                <p className="text-2xl font-bold text-gray-900">{dashboardStats.overdueLoans}</p>
              </div>
            </div>
          </div>

          <div className="bg-white rounded-lg shadow-sm p-6 border border-gray-200">
            <div className="flex items-center">
              <div className="p-2 bg-red-100 rounded-lg">
                <AlertTriangle className="h-6 w-6 text-red-600" />
              </div>
              <div className="ml-4">
                <p className="text-sm font-medium text-gray-600">Overdue Amount</p>
                <p className="text-2xl font-bold text-gray-900">₹{dashboardStats.totalOverdueAmount.toFixed(0)}</p>
              </div>
            </div>
          </div>

          <div className="bg-white rounded-lg shadow-sm p-6 border border-gray-200">
            <div className="flex items-center">
              <div className="p-2 bg-purple-100 rounded-lg">
                <DollarSign className="h-6 w-6 text-purple-600" />
              </div>
              <div className="ml-4">
                <p className="text-sm font-medium text-gray-600">Monthly Due</p>
                <p className="text-2xl font-bold text-gray-900">₹{dashboardStats.monthlyInterestDue.toFixed(0)}</p>
              </div>
            </div>
          </div>
        </div>

        {/* Filters and Actions */}
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 mb-6">
          <div className="p-6">
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
              <div className="flex flex-col sm:flex-row gap-4 flex-1">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 h-4 w-4" />
                  <input
                    type="text"
                    placeholder="Search customers or loan ID..."
                    className="pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                  />
                </div>

                <select
                  className="px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                >
                  <option value="">All Status</option>
                  <option value="current">Current</option>
                  <option value="active">Active</option>
                  <option value="overdue">Overdue</option>
                  <option value="completed">Completed</option>
                </select>
              </div>

              <div className="flex gap-3">
                {selectedLoans.size > 0 && (
                  <button
                    onClick={handleBulkMarkPaid}
                    disabled={markInterestPaid.isPending}
                    className="px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors disabled:opacity-50"
                  >
                    {markInterestPaid.isPending ? 'Processing...' : `Mark Paid (${selectedLoans.size})`}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Loans Table */}
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-6 py-3 text-left">
                    <input
                      type="checkbox"
                      className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                      checked={selectedLoans.size === filteredLoans.length && filteredLoans.length > 0}
                      onChange={() => {
                        if (selectedLoans.size === filteredLoans.length) {
                          setSelectedLoans(new Set())
                        } else {
                          setSelectedLoans(new Set(filteredLoans.map(l => l.id)))
                        }
                      }}
                    />
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Customer</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Loan Amount</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Monthly Interest</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Payment Status</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Missing/Overdue</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Actions</th>
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-gray-200">
                {filteredLoans.map((loan) => (
                  <tr key={loan.id} className="hover:bg-gray-50">
                    <td className="px-6 py-4 whitespace-nowrap">
                      <input
                        type="checkbox"
                        className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                        checked={selectedLoans.has(loan.id)}
                        onChange={() => toggleSelectLoan(loan.id)}
                      />
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="text-sm font-medium text-gray-900">{loan.customer?.name || 'Unknown'}</div>
                      <div className="text-sm text-gray-500">{loan.customer?.phone}</div>
                      <div className="text-xs text-gray-400">ID: {loan.id.substring(0, 8)}...</div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="text-sm font-medium text-gray-900">₹{(loan.loan_amount / 100000).toFixed(1)}L</div>
                      <div className="text-sm text-gray-500">{loan.interest_rate_percent}% annually</div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="text-sm font-medium text-gray-900">₹{loan.monthly_interest?.toFixed(2) || '0.00'}</div>
                      {loan.current_month_paid ? (
                        <div className="flex items-center text-xs text-green-600">
                          <CheckCircle className="h-3 w-3 mr-1" />
                          Current month paid
                        </div>
                      ) : (
                        <div className="flex items-center text-xs text-orange-600">
                          <Clock className="h-3 w-3 mr-1" />
                          Current month due
                        </div>
                      )}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <span className={`inline-flex px-2 py-1 text-xs font-semibold rounded-full ${getStatusColor(getStatusText(loan))}`}>
                        {getStatusText(loan)}
                      </span>
                      <div className="text-xs text-gray-500 mt-1">
                        {loan.paid_payments.length}/{loan.expected_payments.length} paid
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      {loan.missing_payments.length > 0 ? (
                        <div>
                          <div className="text-sm font-medium text-red-600">
                            {loan.missing_payments.length} missing
                          </div>
                          <div className="text-sm text-red-500">
                            ₹{loan.total_overdue_interest?.toFixed(2) || '0.00'}
                          </div>
                          <button
                            onClick={() => viewMissingPayments(loan)}
                            className="text-xs text-blue-600 hover:underline"
                          >
                            View Details
                          </button>
                        </div>
                      ) : (
                        <span className="text-sm text-green-600">Up to date</span>
                      )}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm font-medium">
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => handleViewCustomerProfile(loan.customer)}
                          className="p-1 rounded text-blue-600 hover:text-blue-900"
                          title="View Customer Details"
                        >
                          <User className="h-4 w-4" />
                        </button>
                        <button
                          onClick={() => handleViewLoanDetails(loan)}
                          className="p-1 rounded text-green-600 hover:text-green-900"
                          title="View Loan Details"
                        >
                          <Eye className="h-4 w-4" />
                        </button>
                        {/* Existing actions */}
                        <button
                          onClick={() => handleMarkPaid(loan.id)}
                          disabled={loan.current_month_paid || markInterestPaid.isPending}
                          className={`p-1 rounded ${
                            loan.current_month_paid 
                              ? 'text-gray-400 cursor-not-allowed' 
                              : 'text-green-600 hover:text-green-900'
                          }`}
                          title={loan.current_month_paid ? 'Current month already paid' : 'Mark Current Month Paid'}
                        >
                          <Check className="h-4 w-4" />
                        </button>
                        <button
                          onClick={() => viewInterestHistory(loan)}
                          className="text-blue-600 hover:text-blue-900 p-1 rounded"
                          title="View Payment History"
                        >
                          <History className="h-4 w-4" />
                        </button>
                        {loan.missing_payments.length > 0 && (
                          <button
                            onClick={() => viewMissingPayments(loan)}
                            className="text-orange-600 hover:text-orange-900 p-1 rounded"
                            title="View Missing Payments"
                          >
                            <AlertCircle className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {showCustomerProfile && selectedCustomerProfile && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-lg max-w-3xl w-full max-h-[90vh] overflow-y-auto p-6">
            <div className="flex items-center gap-6 mb-6">
              <img
                src={selectedCustomerProfile.fresh_photo_url || '/placeholder.svg'}
                alt={selectedCustomerProfile.name}
                className="h-24 w-24 rounded-full object-cover border-4 border-white shadow-lg"
                onError={(e) => { e.currentTarget.src = '/placeholder.svg' }}
              />
              <div>
                <h2 className="text-2xl font-bold text-gray-900">{selectedCustomerProfile.name}</h2>
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-gray-600">
                    <Phone className="w-4 h-4" />
                    <span>{selectedCustomerProfile.phone}</span>
                  </div>
                  {selectedCustomerProfile.alt_phone && (
                    <div className="flex items-center gap-2 text-gray-600">
                      <Phone className="w-4 h-4" />
                      <span>Alt: {selectedCustomerProfile.alt_phone}</span>
                    </div>
                  )}
                  {selectedCustomerProfile.id_proof_number && (
                    <div className="flex items-center gap-2 text-gray-600">
                      <CreditCard className="w-4 h-4" />
                      <span>{selectedCustomerProfile.id_proof_number}</span>
                    </div>
                  )}
                </div>
              </div>
              <button
                onClick={() => setShowCustomerProfile(false)}
                className="ml-auto text-gray-400 hover:text-gray-600"
                title="Close"
              >
                <X className="h-6 w-6" />
              </button>
            </div>
            {selectedCustomerProfile.notes && (
              <div className="bg-gray-50 rounded-lg p-4 mb-4">
                <h4 className="font-medium text-lg mb-2">Notes</h4>
                <p className="text-gray-700 whitespace-pre-wrap">{selectedCustomerProfile.notes}</p>
              </div>
            )}
          </div>
        </div>
      )}

      {showLoanDetailsModal && selectedLoanDetails && (
      <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
        <div className="bg-white rounded-lg max-w-4xl w-full max-h-[90vh] overflow-y-auto p-6">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-2xl font-bold">Loan Details</h2>
            <button
              onClick={() => setShowLoanDetailsModal(false)}
              className="text-gray-400 hover:text-gray-600"
            >
              <X className="h-6 w-6" />
            </button>
          </div>
          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3 mb-6">
            <div>
              <div className="text-sm text-muted-foreground">Loan Amount</div>
              <div className="font-bold text-xl">₹{selectedLoanDetails.loan_amount.toLocaleString()}</div>
            </div>
            <div>
              <div className="text-sm text-muted-foreground">Remaining Principal</div>
              <div className="font-bold text-xl">₹{selectedLoanDetails.remaining_principal.toLocaleString()}</div>
            </div>
            <div>
              <div className="text-sm text-muted-foreground">Interest Rate</div>
              <div className="font-bold text-xl">{selectedLoanDetails.interest_rate_percent}% per month</div>
            </div>
          </div>
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4 mb-6">
            <div>
              <div className="text-sm text-muted-foreground">Asset Type</div>
              <div className="font-medium capitalize">{selectedLoanDetails.asset_type}</div>
            </div>
            <div>
              <div className="text-sm text-muted-foreground">Asset Value</div>
              <div className="font-medium">₹{selectedLoanDetails.asset_value?.toLocaleString() || 'N/A'}</div>
            </div>
            <div>
              <div className="text-sm text-muted-foreground">Start Date</div>
              <div className="font-medium">{selectedLoanDetails.start_date}</div>
            </div>
            <div>
              <div className="text-sm text-muted-foreground">Due Date</div>
              <div className="font-medium">{selectedLoanDetails.due_date}</div>
            </div>
          </div>
          <div className="mb-6">
            <h4 className="font-medium text-lg">Asset Description</h4>
            <div className="p-4 bg-gray-50 rounded-lg border">{selectedLoanDetails.asset_description}</div>
          </div>
          {selectedLoanDetails.assets && selectedLoanDetails.assets.length > 0 && (
            <div className="mb-6">
              <h4 className="font-medium text-lg">Asset Images ({selectedLoanDetails.assets.length})</h4>
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                {selectedLoanDetails.assets.map((asset, index) => (
                  <div key={asset.id || index} className="relative group">
                    <div className="aspect-square rounded-lg border-2 border-dashed border-gray-300 bg-gray-100 overflow-hidden">
                      <img
                        src={asset.url}
                        alt={asset.name || `Asset ${index + 1}`}
                        className="w-full h-full object-cover"
                        onError={(e) => { e.target.style.display = 'none'; }}
                      />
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
          {selectedLoanDetails.notes && (
            <div className="mb-6">
              <h4 className="font-medium text-lg">Notes</h4>
              <div className="p-4 bg-gray-50 rounded-lg border">{selectedLoanDetails.notes}</div>
            </div>
          )}
        </div>
      </div>
    )}

        {/* Interest History Modal */}
        {showInterestHistory && selectedLoanForHistory && (
          <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
            <div className="bg-white rounded-lg max-w-4xl w-full max-h-[80vh] overflow-hidden">
              <div className="p-6 border-b border-gray-200">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-xl font-bold">Interest Payment History</h2>
                    <p className="text-gray-600">
                      {selectedLoanForHistory.customer?.name} - Loan: ₹{(selectedLoanForHistory.loan_amount / 100000).toFixed(1)}L
                    </p>
                    <div className="text-sm text-gray-500 mt-1">
                      Payments: {selectedLoanForHistory.paid_payments.length}/{selectedLoanForHistory.expected_payments.length} completed
                    </div>
                  </div>
                  <button
                    onClick={() => setShowInterestHistory(false)}
                    className="text-gray-400 hover:text-gray-600"
                  >
                    <X className="h-6 w-6" />
                  </button>
                </div>
              </div>
              
              <div className="p-6 overflow-y-auto max-h-[60vh]">
                <div className="space-y-4">
                  {selectedLoanForHistory.expected_payments.map((expected) => {
                    const payment = selectedLoanForHistory.payment_status_map[expected.monthYear]
                    const isPaid = payment !== undefined
                    
                    return (
                      <div key={expected.monthYear} className={`border rounded-lg p-4 ${
                        isPaid ? 'border-green-200 bg-green-50' : 'border-red-200 bg-red-50'
                      }`}>
                        <div className="flex items-center justify-between">
                          <div>
                            <div className="flex items-center gap-2">
                              <span className={`inline-flex px-2 py-1 text-xs font-semibold rounded-full ${
                                isPaid ? 'text-green-600 bg-green-100' : 'text-red-600 bg-red-100'
                              }`}>
                                {isPaid ? 'Paid' : 'Missing'}
                              </span>
                              <span className="text-sm font-medium">{expected.displayMonth}</span>
                            </div>
                            <div className="mt-2">
                              <div className="text-lg font-semibold">₹{selectedLoanForHistory.monthly_interest.toFixed(2)}</div>
                              {isPaid ? (
                                <div className="text-sm text-gray-600">
                                  Paid on: {payment.payment_date}
                                  {payment.payment_method && ` via ${payment.payment_method}`}
                                </div>
                              ) : (
                                <div className="text-sm text-red-600">
                                  Due: {expected.dueDate}
                                </div>
                              )}
                            </div>
                          </div>
                          <div className="text-right">
                            {isPaid ? (
                              <CheckCircle className="h-8 w-8 text-green-500" />
                            ) : (
                              <XCircle className="h-8 w-8 text-red-500" />
                            )}
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>
                
                {selectedLoanForHistory.expected_payments.length === 0 && (
                  <div className="text-center py-8 text-gray-500">
                    No payment history available for this loan.
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Missing Payments Modal */}
        {showMissingPayments && selectedLoanForMissing && (
          <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
            <div className="bg-white rounded-lg max-w-4xl w-full max-h-[80vh] overflow-hidden">
              <div className="p-6 border-b border-gray-200">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-xl font-bold text-red-600">Missing Interest Payments</h2>
                    <p className="text-gray-600">
                      {selectedLoanForMissing.customer?.name} - {selectedLoanForMissing.missing_payments.length} payments missing
                    </p>
                    <div className="text-sm text-red-500 mt-1">
                      Total overdue: ₹{selectedLoanForMissing.total_overdue_interest.toFixed(2)}
                    </div>
                  </div>
                  <button
                    onClick={() => setShowMissingPayments(false)}
                    className="text-gray-400 hover:text-gray-600"
                  >
                    <X className="h-6 w-6" />
                  </button>
                </div>
              </div>
              
              <div className="p-6 overflow-y-auto max-h-[60vh]">
                <div className="space-y-4">
                  {selectedLoanForMissing.missing_payments.map((missing) => (
                    <div key={missing.monthYear} className="border border-red-200 rounded-lg p-4 bg-red-50">
                      <div className="flex items-center justify-between">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="inline-flex px-2 py-1 text-xs font-semibold rounded-full text-red-600 bg-red-100">
                              Missing
                            </span>
                            <span className="text-sm font-medium">{missing.displayMonth}</span>
                          </div>
                          <div className="mt-2">
                            <div className="text-lg font-semibold text-red-600">
                              ₹{selectedLoanForMissing.monthly_interest.toFixed(2)}
                            </div>
                            <div className="text-sm text-red-600">
                              Was due: {missing.dueDate}
                            </div>
                          </div>
                        </div>
                        <div className="flex flex-col items-end gap-2">
                          <XCircle className="h-8 w-8 text-red-500" />
                          <button
                            onClick={() => markMissingPaymentPaid.mutate({
                              loanId: selectedLoanForMissing.id,
                              monthYear: missing.monthYear,
                              dueDate: missing.dueDate
                            })}
                            disabled={markMissingPaymentPaid.isPending}
                            className="px-3 py-1 bg-red-600 text-white text-xs rounded hover:bg-red-700 disabled:opacity-50"
                          >
                            {markMissingPaymentPaid.isPending ? 'Recording...' : 'Mark as Paid'}
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
                
                {selectedLoanForMissing.missing_payments.length === 0 && (
                  <div className="text-center py-8 text-green-600">
                    <CheckCircle className="h-12 w-12 mx-auto mb-4" />
                    <p>All payments are up to date!</p>
                  </div>
                )}

                <div className="mt-6 p-4 bg-yellow-50 border border-yellow-200 rounded-lg">
                  <div className="flex items-start gap-2">
                    <Info className="h-5 w-5 text-yellow-600 mt-0.5" />
                    <div className="text-sm text-yellow-800">
                      <p className="font-medium">Payment Calculation Details:</p>
                      <ul className="mt-2 space-y-1 text-xs">
                        <li>• Monthly Interest: ₹{selectedLoanForMissing.monthly_interest.toFixed(2)}</li>
                        <li>• Missing Months: {selectedLoanForMissing.missing_payments.length}</li>
                        <li>• Total Overdue: ₹{selectedLoanForMissing.total_overdue_interest.toFixed(2)}</li>
                        <li>• Loan Started: {new Date(selectedLoanForMissing.start_date).toLocaleDateString()}</li>
                      </ul>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Empty State */}
        {filteredLoans.length === 0 && !loansLoading && (
          <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-12 text-center">
            <div className="text-gray-400 mb-4">
              <DollarSign className="h-12 w-12 mx-auto" />
            </div>
            <h3 className="text-lg font-medium text-gray-900 mb-2">No loans found</h3>
            <p className="text-gray-600 mb-4">
              {searchTerm || statusFilter 
                ? "Try adjusting your filters to see more results."
                : "No active loans available for payment management."
              }
            </p>
          </div>
        )}
      </div>
    </div>
  )
}

export default MortgagePaymentSystem