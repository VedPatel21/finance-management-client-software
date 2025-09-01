import localforage from 'localforage'
import { supabase } from '@/integrations/supabase/client'

export type Operation = {
  id: string
  type: 'create_customer' | 'update_customer' | 'delete_customer' |
        'create_loan' | 'update_loan' | 'delete_loan' |
        'create_payment'
  payload: any
}

const STORE_KEY = 'pawntrack-offline-ops'

async function getQueue(): Promise<Operation[]> {
  return (await localforage.getItem<Operation[]>(STORE_KEY)) || []
}

async function setQueue(ops: Operation[]) {
  await localforage.setItem(STORE_KEY, ops)
}

// Sanitize data to remove file objects and non-database fields
function sanitizePayload(payload: any, operationType: string): any {
  if (!payload || typeof payload !== 'object') return payload

  // Create a clean copy
  const clean = { ...payload }

  // Remove file objects and other non-database fields
  const fileFields = [
    'photoFile', 
    'idProofFile', 
    'profile_photo_url', 
    'id_proof_url',
    'files',
    'attachments'
  ]

  fileFields.forEach(field => {
    delete clean[field]
  })

  // Remove any fields that are File objects or Blob objects
  Object.keys(clean).forEach(key => {
    const value = clean[key]
    if (value instanceof File || value instanceof Blob) {
      delete clean[key]
    }
    // Remove functions
    if (typeof value === 'function') {
      delete clean[key]
    }
    // Remove undefined values
    if (value === undefined) {
      delete clean[key]
    }
  })

  // Specific sanitization for customer operations
  if (operationType.includes('customer')) {
    // Ensure phone numbers are clean strings
    if (clean.phone) {
      clean.phone = String(clean.phone).replace(/[^0-9]/g, '')
    }
    if (clean.alt_phone) {
      clean.alt_phone = String(clean.alt_phone).replace(/[^0-9]/g, '')
      if (clean.alt_phone === '') clean.alt_phone = null
    }
    
    // Trim string fields
    const stringFields = ['name', 'id_proof_number', 'notes']
    stringFields.forEach(field => {
      if (clean[field] && typeof clean[field] === 'string') {
        clean[field] = clean[field].trim() || null
      }
    })
  }

  return clean
}

export async function enqueue(op: Operation) {
  const ops = await getQueue()
  
  // Sanitize the payload before storing
  const sanitizedOp = {
    ...op,
    payload: sanitizePayload(op.payload, op.type)
  }
  
  await setQueue([...ops, sanitizedOp])
}

async function applyOperation(op: Operation) {
  // Double-check sanitization before applying
  const cleanPayload = sanitizePayload(op.payload, op.type)
  
  switch (op.type) {
    case 'create_customer':
      // Ensure we only include database columns for customers
      const customerFields = {
        name: cleanPayload.name,
        phone: cleanPayload.phone,
        alt_phone: cleanPayload.alt_phone || null,
        id_proof_number: cleanPayload.id_proof_number || null,
        notes: cleanPayload.notes || null,
        org_id: cleanPayload.org_id
      }
      return supabase.from('customers').insert(customerFields)
      
    case 'update_customer':
      // For updates, sanitize the values
      const updateFields = sanitizePayload(cleanPayload.values || cleanPayload, op.type)
      const customerId = cleanPayload.id || cleanPayload.values?.id
      if (!customerId) throw new Error('No customer ID for update')
      return supabase.from('customers').update(updateFields).eq('id', customerId)
      
    case 'delete_customer':
      const deleteId = cleanPayload.id
      if (!deleteId) throw new Error('No customer ID for delete')
      return supabase.from('customers').delete().eq('id', deleteId)
      
    case 'create_loan':
      return supabase.from('loans').insert(cleanPayload)
      
    case 'update_loan':
      const loanUpdateFields = cleanPayload.values || cleanPayload
      const loanId = cleanPayload.id || loanUpdateFields.id
      if (!loanId) throw new Error('No loan ID for update')
      return supabase.from('loans').update(loanUpdateFields).eq('id', loanId)
      
    case 'delete_loan':
      const loanDeleteId = cleanPayload.id
      if (!loanDeleteId) throw new Error('No loan ID for delete')
      return supabase.from('loans').delete().eq('id', loanDeleteId)
      
    case 'create_payment':
      return supabase.from('payments').insert(cleanPayload)
      
    default:
      throw new Error(`Unknown operation type: ${op.type}`)
  }
}

export async function processQueue() {
  const ops = await getQueue()
  const remaining: Operation[] = []
  
  for (const op of ops) {
    try {
      console.log('Processing queue operation:', op.type, op.payload)
      const { error } = await applyOperation(op)
      if (error) {
        console.warn('Operation failed, keeping in queue', op, error)
        remaining.push(op)
      } else {
        console.log('Operation succeeded:', op.type, op.id)
      }
    } catch (e) {
      console.warn('Operation exception, keeping in queue', op, e)
      remaining.push(op)
    }
  }
  
  await setQueue(remaining)
  
  if (remaining.length === 0) {
    console.log('All queue operations processed successfully')
  } else {
    console.log(`${remaining.length} operations still pending in queue`)
  }
}

// Function to clear invalid queue items (call this once to clean up)
export async function clearInvalidQueueItems() {
  const ops = await getQueue()
  const validOps = ops.filter(op => {
    // Remove operations with file objects or invalid payloads
    if (!op.payload) return false
    
    // Check for file objects
    const hasFileObjects = Object.values(op.payload).some(value => 
      value instanceof File || value instanceof Blob
    )
    
    // Check for invalid field names
    const hasInvalidFields = Object.keys(op.payload).some(key => 
      key.includes('File') || key === 'profile_photo_url' || key === 'id_proof_url'
    )
    
    return !hasFileObjects && !hasInvalidFields
  })
  
  if (validOps.length !== ops.length) {
    console.log(`Removing ${ops.length - validOps.length} invalid queue items`)
    await setQueue(validOps)
    return ops.length - validOps.length
  }
  
  return 0
}

export function initOfflineQueue() {
  // Clear invalid items on initialization
  clearInvalidQueueItems().then(removedCount => {
    if (removedCount > 0) {
      console.log(`Cleared ${removedCount} invalid queue items on init`)
    }
  })
  
  window.addEventListener('online', () => {
    console.log('Device came online, processing queue')
    processQueue()
  })
  
  // Also process queue immediately if online
  if (navigator.onLine) {
    processQueue()
  }
}