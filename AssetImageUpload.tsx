import { useState, useCallback, useEffect } from 'react'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { useToast } from '@/hooks/use-toast'
import { Upload, X, Image, Loader2, Eye, Download, ZoomIn, ChevronLeft, ChevronRight } from 'lucide-react'
import { cn } from '@/lib/utils'
import { supabase } from '@/integrations/supabase/client'

interface AssetImage {
  id: string
  url: string // This will be the signed URL
  path: string // The key/path in the storage bucket
  name: string
  size?: number
  uploaded_at?: string
}

interface AssetImageUploadProps {
  loanId: string
  images: AssetImage[]
  onImagesChange: (images: AssetImage[]) => void
  maxImages?: number
  disabled?: boolean
  isLoanActive?: boolean
}

interface ImagePreview {
  file: File
  preview: string
  id: string
}

// Helper function to validate UUID format
function isValidUUID(str: string): boolean {
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
  return uuidRegex.test(str)
}

// Helper function to get current user ID
async function getCurrentUserId(): Promise<string | null> {
  try {
    const { data: { user }, error } = await supabase.auth.getUser()
    if (error || !user) {
      console.error('Error getting current user:', error)
      return null
    }
    return user.id
  } catch (error) {
    console.error('Error getting current user:', error)
    return null
  }
}

// Helper function to get fresh signed URLs for loan asset images
async function getLoanAssetUrl(loanId: string, storedPath: string): Promise<string | null> {
  try {
    const { data, error } = await supabase.storage
      .from('loan_assets')
      .createSignedUrl(storedPath, 86400) // 24 hours
    
    if (error || !data?.signedUrl) {
      console.error('Error creating signed URL:', error)
      return null
    }
    
    return data.signedUrl
  } catch (error) {
    console.error('Error getting asset URL:', error)
    return null
  }
}

// Helper function to upload file safely with proper user context
async function uploadFileToStorage(filePath: string, file: File, loanId: string) {
  try {
    // Get current user ID for RLS compliance
    const userId = await getCurrentUserId()
    if (!userId) {
      throw new Error('User not authenticated')
    }

    console.log('Uploading with user ID:', userId, 'to path:', filePath)

    // Always use user-scoped paths for RLS compliance
    const fileName = filePath.split('/').pop()
    const timestamp = Date.now()
    
    let finalPath: string
    if (isValidUUID(loanId) && !loanId.startsWith('temp-')) {
      // For real loans, use: userId/loans/loanId/filename
      finalPath = `${userId}/loans/${loanId}/${fileName}`
    } else {
      // For temporary loans, use: userId/temp/timestamp/filename
      finalPath = `${userId}/temp/${timestamp}/${fileName}`
    }

    console.log('Final upload path:', finalPath)

    // Try the upload with basic options first
    const { data, error } = await supabase.storage
      .from('loan_assets')
      .upload(finalPath, file, {
        cacheControl: '3600',
        upsert: true,
        contentType: file.type
      })
    
    if (error) {
      console.error('Upload failed:', error)
      
      // Provide more specific error messages
      if (error.message.includes('row-level security policy')) {
        throw new Error('Permission denied: Please check storage bucket policies or contact administrator')
      } else if (error.message.includes('Duplicate')) {
        // Try with a more unique filename
        const uniqueFileName = `${timestamp}-${Math.random().toString(36).substring(2)}-${fileName}`
        const retryPath = isValidUUID(loanId) && !loanId.startsWith('temp-') 
          ? `${userId}/loans/${loanId}/${uniqueFileName}`
          : `${userId}/temp/${timestamp}/${uniqueFileName}`
          
        const { data: retryData, error: retryError } = await supabase.storage
          .from('loan_assets')
          .upload(retryPath, file, {
            cacheControl: '3600',
            upsert: false,
            contentType: file.type
          })
          
        if (retryError) {
          throw retryError
        }
        return { ...retryData, path: retryPath }
      }
      
      throw error
    }
    
    return { ...data, path: finalPath }
  } catch (uploadError) {
    console.error('Upload error:', uploadError)
    throw uploadError
  }
}

// Lightbox/Gallery Modal Component
function ImageLightbox({ 
  isOpen, 
  onClose, 
  images, 
  currentIndex, 
  onIndexChange 
}: {
  isOpen: boolean
  onClose: () => void
  images: AssetImage[]
  currentIndex: number
  onIndexChange: (index: number) => void
}) {
  const currentImage = images[currentIndex]
  
  const handlePrevious = () => {
    onIndexChange(currentIndex > 0 ? currentIndex - 1 : images.length - 1)
  }

  const handleNext = () => {
    onIndexChange(currentIndex < images.length - 1 ? currentIndex + 1 : 0)
  }

  const handleKeyDown = useCallback((e: KeyboardEvent) => {
    if (e.key === 'ArrowLeft') handlePrevious()
    if (e.key === 'ArrowRight') handleNext()
    if (e.key === 'Escape') onClose()
  }, [currentIndex, images.length])

  useEffect(() => {
    if (isOpen) {
      document.addEventListener('keydown', handleKeyDown)
      return () => document.removeEventListener('keydown', handleKeyDown)
    }
  }, [isOpen, handleKeyDown])

  if (!currentImage) return null

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-4xl max-h-[90vh] p-0">
        <DialogHeader className="p-4 pb-2">
          <DialogTitle className="flex items-center justify-between">
            <span className="truncate">{currentImage.name}</span>
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <span>{currentIndex + 1} of {images.length}</span>
              <Button
                size="sm"
                variant="outline"
                onClick={() => window.open(currentImage.url, '_blank')}
              >
                <Download className="w-4 h-4 mr-1" />
                Download
              </Button>
            </div>
          </DialogTitle>
          <DialogDescription>
            View asset image in full size. Use arrow keys to navigate between images.
          </DialogDescription>
        </DialogHeader>
        
        <div className="relative flex-1 p-4">
          <img
            src={currentImage.url}
            alt={currentImage.name}
            className="w-full h-auto max-h-[60vh] object-contain mx-auto rounded-lg"
            onError={(e) => {
              const img = e.target as HTMLImageElement
              img.src = '/placeholder-image.png' // Fallback image
            }}
          />
          
          {images.length > 1 && (
            <>
              <Button
                size="sm"
                variant="outline"
                className="absolute left-6 top-1/2 transform -translate-y-1/2"
                onClick={handlePrevious}
              >
                <ChevronLeft className="w-4 h-4" />
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="absolute right-6 top-1/2 transform -translate-y-1/2"
                onClick={handleNext}
              >
                <ChevronRight className="w-4 h-4" />
              </Button>
            </>
          )}
        </div>

        {/* Thumbnail strip */}
        {images.length > 1 && (
          <div className="p-4 pt-0">
            <div className="flex gap-2 overflow-x-auto pb-2">
              {images.map((image, index) => (
                <img
                  key={image.id}
                  src={image.url}
                  alt={image.name}
                  className={cn(
                    "w-16 h-16 object-cover rounded cursor-pointer flex-shrink-0",
                    index === currentIndex ? "ring-2 ring-primary" : "opacity-60 hover:opacity-100"
                  )}
                  onClick={() => onIndexChange(index)}
                  onError={(e) => {
                    const img = e.target as HTMLImageElement
                    img.src = '/placeholder-image.png' // Fallback image
                  }}
                />
              ))}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}

export function AssetImageUpload({ 
  loanId, 
  images, 
  onImagesChange, 
  maxImages = 10,
  disabled = false,
  isLoanActive = true
}: AssetImageUploadProps) {
  const { toast } = useToast()
  const [uploading, setUploading] = useState(false)
  const [previews, setPreviews] = useState<ImagePreview[]>([])
  const [lightboxOpen, setLightboxOpen] = useState(false)
  const [lightboxIndex, setLightboxIndex] = useState(0)
  const [dragActive, setDragActive] = useState(false)

  // Validate loanId on component mount - remove warning for temp IDs as they're expected
  useEffect(() => {
    if (!loanId) {
      console.error('AssetImageUpload: loanId is required')
      toast({
        title: 'Configuration Error',
        description: 'Loan ID is required for image uploads',
        variant: 'destructive'
      })
      return
    }

    // Only log info for temp IDs, not a warning since it's expected behavior
    if (loanId.startsWith('temp-')) {
      console.log('AssetImageUpload: Using temporary loan ID:', loanId)
    } else if (!isValidUUID(loanId)) {
      console.warn('AssetImageUpload: loanId is not a valid UUID format:', loanId)
    }
  }, [loanId])

  const onDragEnter = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setDragActive(true)
  }, [])

  const onDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setDragActive(false)
  }, [])

  const onDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
  }, [])

  const onDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setDragActive(false)

    const files = Array.from(e.dataTransfer.files)
    handleFiles(files)
  }, [images.length, maxImages])

  const handleFiles = (files: File[]) => {
    if (images.length + files.length > maxImages) {
      toast({
        title: 'Too many images',
        description: `Maximum ${maxImages} images allowed`,
        variant: 'destructive'
      })
      return
    }

    // Validate files
    const validFiles = files.filter(file => {
      if (!file.type.match(/^image\/(jpeg|jpg|png|webp)$/)) {
        toast({
          title: 'Invalid file type',
          description: `${file.name} is not a supported image format (JPEG, PNG, WebP)`,
          variant: 'destructive'
        })
        return false
      }
      if (file.size > 5 * 1024 * 1024) { // 5MB
        toast({
          title: 'File too large',
          description: `${file.name} is larger than 5MB`,
          variant: 'destructive'
        })
        return false
      }
      return true
    })

    // Create previews
    const newPreviews: ImagePreview[] = validFiles.map(file => ({
      file,
      preview: URL.createObjectURL(file),
      id: `preview-${Date.now()}-${Math.random()}`
    }))
    
    setPreviews(prev => [...prev, ...newPreviews])
  }

  const handleFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      handleFiles(Array.from(e.target.files))
      // Reset the input value to allow re-uploading the same file
      e.target.value = ''
    }
  }

  const uploadImages = async () => {
    if (previews.length === 0) return
    
    if (!loanId) {
      toast({
        title: 'Upload Error',
        description: 'No loan ID provided',
        variant: 'destructive'
      })
      return
    }

    // Check if user is authenticated
    const userId = await getCurrentUserId()
    if (!userId) {
      toast({
        title: 'Authentication Error',
        description: 'You must be logged in to upload images',
        variant: 'destructive'
      })
      return
    }

    setUploading(true)
    const uploadedImages: AssetImage[] = []
    let successCount = 0

    try {
      console.log('Starting upload process for', previews.length, 'files to loan:', loanId, 'with user:', userId)

      for (const preview of previews) {
        try {
          // Generate unique filename
          const fileExt = preview.file.name.split('.').pop()?.toLowerCase() || 'jpg'
          const fileName = `${Date.now()}-${Math.random().toString(36).substring(2)}.${fileExt}`
          
          // Use a simple temp path structure that will work with user-scoped RLS
          const tempPath = `temp/${fileName}`

          console.log('Uploading file:', preview.file.name, 'to temp path:', tempPath)

          // Upload to Supabase Storage using the safe upload function
          const uploadData = await uploadFileToStorage(tempPath, preview.file, loanId)
          const actualPath = uploadData.path || tempPath

          console.log('Upload successful, creating signed URL for:', actualPath)

          // Create a signed URL for the newly uploaded file
          const signedUrl = await getLoanAssetUrl(loanId, actualPath)

          if (!signedUrl) {
            console.error('Failed to create signed URL for:', actualPath)
            toast({
              title: 'URL generation failed',
              description: `Failed to generate URL for ${preview.file.name}`,
              variant: 'destructive'
            })
            // Clean up the orphaned file
            try {
              await supabase.storage.from('loan_assets').remove([actualPath])
            } catch (cleanupError) {
              console.error('Failed to cleanup orphaned file:', cleanupError)
            }
            continue
          }

          console.log('Generated signed URL successfully')

          // Create image record
          const imageId = `img_${Date.now()}_${Math.random().toString(36).substring(2)}`
          const newImage: AssetImage = {
            id: imageId,
            url: signedUrl,
            path: actualPath, // Store the actual path used
            name: preview.file.name,
            size: preview.file.size,
            uploaded_at: new Date().toISOString()
          }

          uploadedImages.push(newImage)
          successCount++
          console.log('Image record created successfully:', newImage)

        } catch (error) {
          console.error('Error uploading file:', preview.file.name, error)
          let errorMessage = `Failed to upload ${preview.file.name}`
          
          if (error instanceof Error) {
            if (error.message.includes('Permission denied')) {
              errorMessage = 'Upload failed: Storage permissions not configured. Please contact administrator to set up bucket policies.'
            } else if (error.message.includes('User not authenticated')) {
              errorMessage += ' - Please log in first.'
            } else if (error.message.includes('row-level security policy')) {
              errorMessage = 'Upload failed: Storage bucket needs proper RLS policies. Please contact administrator.'
            } else {
              errorMessage += ` - ${error.message}`
            }
          }
          
          toast({
            title: 'Upload error',
            description: errorMessage,
            variant: 'destructive'
          })
        }
      }

      if (uploadedImages.length > 0) {
        // Update the images list
        const updatedImages = [...images, ...uploadedImages]
        onImagesChange(updatedImages)
        
        // Save the asset URLs to the loans table - only if loanId is a valid UUID (not temporary)
        if (isValidUUID(loanId) && !loanId.startsWith('temp-')) {
          try {
            const assetPaths = updatedImages.map(img => img.path)
            const { error: updateError } = await supabase
              .from('loans')
              .update({ 
                loan_assets_url: assetPaths // Save array of paths to the loan_assets_url column
              })
              .eq('id', loanId)
            
            if (updateError) {
              console.error('Failed to update loan with asset URLs:', updateError)
              toast({
                title: 'Database update failed',
                description: 'Images uploaded but failed to save to loan record',
                variant: 'destructive'
              })
            } else {
              console.log('Successfully updated loan with asset URLs')
            }
          } catch (dbError) {
            console.error('Database update error:', dbError)
            toast({
              title: 'Database update error',
              description: 'Images uploaded but database update failed',
              variant: 'destructive'
            })
          }
        } else {
          console.log('Temporary loan ID detected - images will be linked when loan is saved')
        }
        
        setPreviews([])
        
        toast({
          title: 'Upload successful',
          description: `${successCount} image${successCount !== 1 ? 's' : ''} uploaded successfully`
        })
        
        console.log('All uploads completed. Successfully uploaded:', successCount, 'files')
      } else {
        toast({
          title: 'Upload failed',
          description: 'No images were uploaded successfully. Please check storage bucket policies.',
          variant: 'destructive'
        })
      }

    } catch (error) {
      console.error('General upload error:', error)
      toast({
        title: 'Upload failed',
        description: 'An unexpected error occurred during upload. Please contact administrator.',
        variant: 'destructive'
      })
    } finally {
      setUploading(false)
    }
  }

  const removePreview = (previewId: string) => {
    setPreviews(prev => {
      const preview = prev.find(p => p.id === previewId)
      if (preview) {
        URL.revokeObjectURL(preview.preview)
      }
      return prev.filter(p => p.id !== previewId)
    })
  }

  const removeImage = async (imageId: string, imagePath: string) => {
    try {
      // Delete from Supabase Storage using the direct path
      const { error } = await supabase.storage
        .from('loan_assets')
        .remove([imagePath])

      if (error) {
        console.error('Delete error:', error)
      }

      // Remove from local state
      const updatedImages = images.filter(img => img.id !== imageId)
      onImagesChange(updatedImages)

      // Update the loans table with the new asset URLs - only if loanId is valid UUID (not temporary)
      if (isValidUUID(loanId) && !loanId.startsWith('temp-')) {
        try {
          const assetPaths = updatedImages.map(img => img.path)
          await supabase
            .from('loans')
            .update({ 
              loan_assets_url: assetPaths.length > 0 ? assetPaths : null 
            })
            .eq('id', loanId)
        } catch (dbError) {
          console.error('Failed to update loan after image removal:', dbError)
        }
      }
      
      toast({
        title: 'Image removed',
        description: 'Image deleted successfully'
      })
    } catch (error) {
      console.error('Delete error:', error)
      // Still remove from UI as fallback
      const updatedImages = images.filter(img => img.id !== imageId)
      onImagesChange(updatedImages)
      toast({
        title: 'Image removed',
        description: 'Image removed from list (storage deletion may have failed)',
        variant: 'destructive'
      })
    }
  }

  const openLightbox = (index: number) => {
    setLightboxIndex(index)
    setLightboxOpen(true)
  }

  const formatFileSize = (bytes?: number) => {
    if (!bytes) return ''
    if (bytes < 1024) return bytes + ' B'
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB'
    return (bytes / (1024 * 1024)).toFixed(1) + ' MB'
  }

  const canAddImages = isLoanActive && !disabled && images.length < maxImages

  // Clean up preview URLs on unmount
  useEffect(() => {
    return () => {
      previews.forEach(preview => {
        URL.revokeObjectURL(preview.preview)
      })
    }
  }, [])

  // Don't render if no loanId
  if (!loanId) {
    return (
      <div className="text-center p-8 text-muted-foreground">
        <p>Loan ID is required to upload images</p>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {/* Upload Area */}
      {canAddImages && (
        <div
          className={cn(
            "border-2 border-dashed rounded-lg p-6 text-center cursor-pointer transition-colors",
            dragActive ? "border-primary bg-primary/5" : "border-muted-foreground/25",
            uploading ? "opacity-50 cursor-not-allowed" : "hover:border-primary hover:bg-primary/5"
          )}
          onDragEnter={onDragEnter}
          onDragLeave={onDragLeave}
          onDragOver={onDragOver}
          onDrop={onDrop}
          onClick={() => !uploading && document.getElementById('asset-file-input')?.click()}
        >
          <input
            id="asset-file-input"
            type="file"
            multiple
            accept="image/jpeg,image/jpg,image/png,image/webp"
            onChange={handleFileInput}
            className="hidden"
            disabled={uploading}
          />
          <Upload className="w-8 h-8 mx-auto mb-2 text-muted-foreground" />
          {dragActive ? (
            <p>Drop the images here...</p>
          ) : (
            <div>
              <p className="font-medium">Click to upload or drag and drop</p>
              <p className="text-sm text-muted-foreground">
                JPEG, PNG, WebP up to 5MB each • {images.length}/{maxImages} used
              </p>
            </div>
          )}
        </div>
      )}

      {/* Preview Images (Ready to upload) */}
      {previews.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="font-medium">Ready to upload ({previews.length}):</h4>
            <div className="flex gap-2">
              <Button
                variant="outline"
                onClick={() => {
                  previews.forEach(preview => URL.revokeObjectURL(preview.preview))
                  setPreviews([])
                }}
                disabled={uploading}
              >
                Clear All
              </Button>
              <Button onClick={uploadImages} disabled={uploading}>
                {uploading ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    Uploading...
                  </>
                ) : (
                  `Upload ${previews.length} image${previews.length !== 1 ? 's' : ''}`
                )}
              </Button>
            </div>
          </div>
          
          <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-3">
            {previews.map((preview) => (
              <div key={preview.id} className="relative group">
                <img
                  src={preview.preview}
                  alt="Preview"
                  className="w-full h-24 object-cover rounded-lg"
                />
                <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity rounded-lg flex items-center justify-center">
                  <Button
                    size="sm"
                    variant="destructive"
                    className="w-8 h-8 p-0"
                    onClick={(e) => {
                      e.stopPropagation()
                      removePreview(preview.id)
                    }}
                    disabled={uploading}
                  >
                    <X className="w-4 h-4" />
                  </Button>
                </div>
                <div className="absolute bottom-1 left-1 right-1 bg-black/70 text-white text-xs p-1 rounded truncate">
                  {preview.file.name}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Uploaded Images Gallery */}
      {images.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="font-medium">Asset Images ({images.length}):</h4>
            {!isLoanActive && (
              <div className="text-xs text-muted-foreground flex items-center gap-1">
                <Eye className="w-3 h-3" />
                View only (loan closed)
              </div>
            )}
          </div>
          
          <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-3">
            {images.map((image, index) => (
              <div key={image.id} className="relative group">
                <img
                  src={image.url}
                  alt={image.name}
                  className="w-full h-24 object-cover rounded-lg cursor-pointer hover:opacity-90 transition-opacity"
                  onClick={() => openLightbox(index)}
                  onError={(e) => {
                    console.error('Failed to load image:', image.url)
                    const img = e.target as HTMLImageElement
                    img.src = '/placeholder-image.png' // Fallback image
                  }}
                />
                
                {/* Hover overlay */}
                <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity rounded-lg flex items-center justify-center gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    className="w-8 h-8 p-0"
                    onClick={(e) => {
                      e.stopPropagation()
                      openLightbox(index)
                    }}
                  >
                    <ZoomIn className="w-4 h-4" />
                  </Button>
                  
                  {isLoanActive && !disabled && (
                    <Button
                      size="sm"
                      variant="destructive"
                      className="w-8 h-8 p-0"
                      onClick={(e) => {
                        e.stopPropagation()
                        removeImage(image.id, image.path)
                      }}
                    >
                      <X className="w-4 h-4" />
                    </Button>
                  )}
                </div>

                {/* Image info overlay */}
                <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/70 to-transparent p-2 rounded-b-lg">
                  <div className="text-white text-xs truncate">{image.name}</div>
                  {image.size && (
                    <div className="text-white/70 text-xs">{formatFileSize(image.size)}</div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Empty state */}
      {images.length === 0 && previews.length === 0 && (
        <div className="flex items-center justify-center gap-2 text-sm text-muted-foreground bg-muted/30 rounded-lg p-8">
          <Image className="w-5 h-5" />
          <span>
            {canAddImages 
              ? "At least one asset image is required" 
              : "No asset images uploaded"
            }
          </span>
        </div>
      )}

      {/* Requirements info */}
      {canAddImages && (
        <div className="text-xs text-muted-foreground space-y-1">
          <div>• Supported formats: JPEG, PNG, WebP</div>
          <div>• Maximum file size: 5MB per image</div>
          <div>• Maximum images: {maxImages}</div>
          <div>• Images are required for loan approval</div>
        </div>
      )}

      {/* Storage Policy Warning */}
      {canAddImages && (
        <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 text-sm">
          <div className="font-medium text-amber-800 mb-1">Storage Setup Required</div>
          <div className="text-amber-700">
            If uploads fail, your Supabase storage bucket needs RLS policies. Contact your administrator to set up proper bucket policies for the 'loan_assets' bucket.
          </div>
        </div>
      )}

      {/* Image Lightbox Modal */}
      <ImageLightbox
        isOpen={lightboxOpen}
        onClose={() => setLightboxOpen(false)}
        images={images}
        currentIndex={lightboxIndex}
        onIndexChange={setLightboxIndex}
      />
    </div>
  )
}