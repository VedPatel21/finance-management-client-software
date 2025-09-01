import { useEffect } from 'react'
import { supabase } from '@/integrations/supabase/client'
import { useQuery } from '@tanstack/react-query'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/hooks/useAuth'
import { useNavigate } from 'react-router-dom'
import { Skeleton } from '@/components/ui/skeleton'
import { addMonths, eachMonthOfInterval, endOfMonth, format, parseISO, startOfMonth, subMonths } from 'date-fns'
import { ChartContainer, ChartTooltip, ChartTooltipContent } from '@/components/ui/chart'
import { Bar, BarChart, CartesianGrid, Line, LineChart, XAxis, YAxis, ResponsiveContainer, Tooltip } from 'recharts'
import { AlertTriangle, BadgeDollarSign, Banknote, Users, TrendingUp, Activity } from 'lucide-react'

export default function Dashboard() {
  const { orgId } = useAuth()
  const navigate = useNavigate()

  const now = new Date()
  const monthStart = startOfMonth(now)
  const monthEnd = endOfMonth(now)
  const last12Start = startOfMonth(subMonths(now, 11))
  const monthStartStr = format(monthStart, 'yyyy-MM-dd')
  const monthEndStr = format(monthEnd, 'yyyy-MM-dd')
  const last12StartStr = format(last12Start, 'yyyy-MM-dd')

  const { data, isLoading, refetch } = useQuery({
    queryKey: ['dashboard', orgId],
    queryFn: async () => {
      if (!orgId) return null

      // Fetch core data from database
      const [loansRes, paymentsRes, customersRes] = await Promise.all([
        supabase
          .from('loans')
          .select('id, status, loan_amount, start_date, customer_id, interest_rate_percent, remaining_principal')
          .eq('org_id', orgId),
        supabase
          .from('payments')
          .select('id, amount, payment_date, type, loan_id')
          .eq('org_id', orgId)
          .gte('payment_date', last12StartStr),
        supabase
          .from('customers')
          .select('id, name, created_at')
          .eq('org_id', orgId)
      ])

      const loans = loansRes.data || []
      const payments = paymentsRes.data || []
      const customers = customersRes.data || []

      // Calculate KPIs from real data
      const activeLoans = loans.filter(loan => loan.status === 'active')
      const overdueLoans = loans.filter(loan => loan.status === 'overdue')
      
      const totalLoanAmount = activeLoans.reduce((sum, loan) => sum + (loan.loan_amount || 0), 0)
      const totalOutstanding = activeLoans.reduce((sum, loan) => sum + (loan.remaining_principal || 0), 0)

      // Monthly payments for the last 12 months
      const monthlyTicks = eachMonthOfInterval({ start: last12Start, end: monthEnd })
      const monthlyPayments = monthlyTicks.map((month) => {
        const monthKey = format(month, 'yyyy-MM')
        const monthPayments = payments.filter(payment => 
          format(parseISO(payment.payment_date), 'yyyy-MM') === monthKey
        )
        const totalAmount = monthPayments.reduce((sum, payment) => sum + (payment.amount || 0), 0)
        
        return {
          month: format(month, 'MMM'),
          amount: totalAmount,
          count: monthPayments.length
        }
      })

      // Monthly loan disbursements
      const monthlyDisbursements = monthlyTicks.map((month) => {
        const monthKey = format(month, 'yyyy-MM')
        const monthLoans = loans.filter(loan => 
          format(parseISO(loan.start_date), 'yyyy-MM') === monthKey
        )
        const totalAmount = monthLoans.reduce((sum, loan) => sum + (loan.loan_amount || 0), 0)
        
        return {
          month: format(month, 'MMM'),
          disbursed: totalAmount,
          count: monthLoans.length
        }
      })

      // Current month statistics
      const currentMonthPayments = payments.filter(payment => {
        const paymentDate = parseISO(payment.payment_date)
        return paymentDate >= monthStart && paymentDate <= monthEnd
      })
      const currentMonthAmount = currentMonthPayments.reduce((sum, payment) => sum + (payment.amount || 0), 0)

      // Portfolio health indicators
      const portfolioHealth = {
        totalLoans: loans.length,
        activeLoans: activeLoans.length,
        overdueLoans: overdueLoans.length,
        overdueRate: loans.length > 0 ? ((overdueLoans.length / loans.length) * 100).toFixed(1) : '0'
      }

      // Recent activity (last 30 days)
      const thirtyDaysAgo = subMonths(now, 1)
      const recentPayments = payments.filter(payment => 
        parseISO(payment.payment_date) >= thirtyDaysAgo
      ).length

      const recentLoans = loans.filter(loan => 
        parseISO(loan.start_date) >= thirtyDaysAgo
      ).length

      return {
        kpis: {
          totalActiveLoans: activeLoans.length,
          totalOverdueLoans: overdueLoans.length,
          totalLoanAmount,
          totalOutstanding,
          currentMonthPayments: currentMonthAmount,
          totalCustomers: customers.length,
          portfolioHealth,
          recentActivity: {
            payments: recentPayments,
            loans: recentLoans
          }
        },
        charts: {
          monthlyPayments,
          monthlyDisbursements
        },
        overdueLoans: overdueLoans.map(loan => ({
          id: loan.id,
          customer_id: loan.customer_id,
          amount: loan.remaining_principal || 0,
          start_date: loan.start_date
        }))
      }
    },
    enabled: !!orgId,
  })

  // Real-time updates
  useEffect(() => {
    if (!orgId) return
    const channel = supabase
      .channel('dashboard')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'loans' }, () => refetch())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'payments' }, () => refetch())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'customers' }, () => refetch())
      .subscribe()
    return () => { supabase.removeChannel(channel) }
  }, [orgId, refetch])

  useEffect(() => {
    document.title = 'Mortgage Dashboard – Analytics & Reports'
    const meta = document.querySelector("meta[name='description']") as HTMLMetaElement | null
    if (meta) meta.content = 'Professional mortgage business dashboard with real-time analytics and reports.'
  }, [])

  const kpis = data?.kpis
  const charts = data?.charts

  return (
    <div className="space-y-6 p-6">
      <div className="flex justify-between items-center">
        <h1 className="text-3xl font-bold text-gray-900">Dashboard</h1>
        <div className="flex gap-3">
          <Button onClick={() => navigate('/customers')} className="bg-blue-600 hover:bg-blue-700">
            Manage Customers
          </Button>
          <Button onClick={() => navigate('/loans')} className="bg-green-600 hover:bg-green-700">
            Manage Loans
          </Button>
          <Button onClick={() => navigate('/payments')} className="bg-purple-600 hover:bg-purple-700">
            Manage Payments
          </Button>
        </div>
      </div>

      {/* KPI Overview */}
      <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-4">
        <Card className="border border-gray-200 shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-gray-600">Active Loans</CardTitle>
            <BadgeDollarSign className="h-5 w-5 text-green-600" />
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <Skeleton className="h-8 w-20" />
            ) : (
              <div className="text-2xl font-bold text-gray-900">{kpis?.totalActiveLoans || 0}</div>
            )}
            <p className="text-xs text-gray-500 mt-1">Currently active</p>
          </CardContent>
        </Card>

        <Card className="border border-gray-200 shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-gray-600">Overdue Loans</CardTitle>
            <AlertTriangle className="h-5 w-5 text-red-600" />
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <Skeleton className="h-8 w-20" />
            ) : (
              <div className="text-2xl font-bold text-red-600">{kpis?.totalOverdueLoans || 0}</div>
            )}
            <p className="text-xs text-gray-500 mt-1">
              {kpis?.portfolioHealth?.overdueRate}% of portfolio
            </p>
          </CardContent>
        </Card>

        <Card className="border border-gray-200 shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-gray-600">Outstanding Amount</CardTitle>
            <Banknote className="h-5 w-5 text-blue-600" />
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <Skeleton className="h-8 w-20" />
            ) : (
              <div className="text-2xl font-bold text-gray-900">
                ${(kpis?.totalOutstanding || 0).toLocaleString()}
              </div>
            )}
            <p className="text-xs text-gray-500 mt-1">Total principal remaining</p>
          </CardContent>
        </Card>

        <Card className="border border-gray-200 shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-gray-600">This Month Collections</CardTitle>
            <TrendingUp className="h-5 w-5 text-green-600" />
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <Skeleton className="h-8 w-20" />
            ) : (
              <div className="text-2xl font-bold text-green-600">
                ${(kpis?.currentMonthPayments || 0).toLocaleString()}
              </div>
            )}
            <p className="text-xs text-gray-500 mt-1">Payments received</p>
          </CardContent>
        </Card>
      </div>

      {/* Portfolio Summary */}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="border border-gray-200 shadow-sm">
          <CardHeader>
            <CardTitle className="text-lg font-semibold text-gray-900">Portfolio Summary</CardTitle>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <div className="space-y-2">
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-3/4" />
                <Skeleton className="h-4 w-1/2" />
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex justify-between">
                  <span className="text-sm text-gray-600">Total Customers</span>
                  <span className="font-medium">{kpis?.totalCustomers || 0}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-sm text-gray-600">Total Loans</span>
                  <span className="font-medium">{kpis?.portfolioHealth?.totalLoans || 0}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-sm text-gray-600">Disbursed Amount</span>
                  <span className="font-medium">${(kpis?.totalLoanAmount || 0).toLocaleString()}</span>
                </div>
                <div className="border-t pt-2">
                  <div className="flex justify-between">
                    <span className="text-sm text-gray-600">Recent Activity (30 days)</span>
                  </div>
                  <div className="flex justify-between text-xs text-gray-500 mt-1">
                    <span>{kpis?.recentActivity?.loans || 0} new loans</span>
                    <span>{kpis?.recentActivity?.payments || 0} payments</span>
                  </div>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-2 border border-gray-200 shadow-sm">
          <CardHeader>
            <CardTitle className="text-lg font-semibold text-gray-900">Monthly Collections</CardTitle>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <Skeleton className="h-64 w-full" />
            ) : (
              <ChartContainer config={{ amount: { label: "Collections", color: "#3b82f6" } }} className="h-64">
                <BarChart data={charts?.monthlyPayments || []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                  <XAxis dataKey="month" stroke="#666" fontSize={12} />
                  <YAxis stroke="#666" fontSize={12} />
                  <ChartTooltip content={<ChartTooltipContent />} />
                  <Bar dataKey="amount" fill="#3b82f6" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ChartContainer>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Loan Disbursements Trend */}
      <Card className="border border-gray-200 shadow-sm">
        <CardHeader>
          <CardTitle className="text-lg font-semibold text-gray-900">Loan Disbursements Trend</CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <Skeleton className="h-64 w-full" />
          ) : (
            <ChartContainer config={{ disbursed: { label: "Disbursed", color: "#10b981" } }} className="h-64">
              <LineChart data={charts?.monthlyDisbursements || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                <XAxis dataKey="month" stroke="#666" fontSize={12} />
                <YAxis stroke="#666" fontSize={12} />
                <ChartTooltip content={<ChartTooltipContent />} />
                <Line 
                  type="monotone" 
                  dataKey="disbursed" 
                  stroke="#10b981" 
                  strokeWidth={3}
                  dot={{ fill: '#10b981', strokeWidth: 2, r: 4 }}
                />
              </LineChart>
            </ChartContainer>
          )}
        </CardContent>
      </Card>

      {/* Quick Actions & Alerts */}
      {data?.overdueLoans && data.overdueLoans.length > 0 && (
        <Card className="border border-red-200 bg-red-50 shadow-sm">
          <CardHeader>
            <CardTitle className="text-lg font-semibold text-red-800 flex items-center gap-2">
              <AlertTriangle className="h-5 w-5" />
              Attention Required
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-red-700 mb-3">
              You have {data.overdueLoans.length} overdue loans requiring immediate attention.
            </p>
            <Button 
              onClick={() => navigate('/loans?status=overdue')} 
              className="bg-red-600 hover:bg-red-700"
            >
              Review Overdue Loans
            </Button>
          </CardContent>
        </Card>
      )}
    </div>
  )
}