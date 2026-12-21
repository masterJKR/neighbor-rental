import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/useAuth'
import { getAuthErrorMessage } from '../utils/authErrors'
import { mapToLabCategory } from '../utils/labItemCategory'
import Footer from './Footer'
import Header from './Header'

const STORAGE_BUCKET_NAME = 'rental-images'
const categoryOptions = [
  { value: 'TOOL', label: '공구' },
  { value: 'CAMPING', label: '캠핑' },
  { value: 'APPLIANCE', label: '가전' },
  { value: 'HOME', label: '생활' },
  { value: 'ETC', label: '기타' },
] as const
const conditionOptions = ['새 상품 수준', '양호', '사용감 있음'] as const

type FormValues = {
  item_name: string
  category_id: string
  condition: string
  daily_price: string
  description: string
}

type FieldErrors = Partial<Record<keyof FormValues | 'image', string>>

const initialValues: FormValues = {
  item_name: '',
  category_id: '',
  condition: '',
  daily_price: '',
  description: '',
}

export default function RegisterItemPage() {
  const { isLoading: isAuthLoading, user } = useAuth()
  const navigate = useNavigate()
  const [values, setValues] = useState(initialValues)
  const [imageFile, setImageFile] = useState<File | null>(null)
  const [imagePreview, setImagePreview] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  useEffect(() => {
    if (!imagePreview) return
    return () => URL.revokeObjectURL(imagePreview)
  }, [imagePreview])

  const handleImageChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    setFieldErrors((current) => ({ ...current, image: undefined }))
    setFormError(null)
    if (!file) {
      setImageFile(null)
      setImagePreview(null)
      return
    }
    if (!file.type.startsWith('image/')) {
      setImageFile(null)
      setImagePreview(null)
      setFieldErrors((current) => ({
        ...current,
        image: '이미지 파일만 선택할 수 있습니다.',
      }))
      event.target.value = ''
      return
    }

    setImageFile(file)
    setImagePreview(URL.createObjectURL(file))
  }

  const validate = () => {
    const errors: FieldErrors = {}
    if (!values.item_name.trim()) errors.item_name = '물품명을 입력해 주세요.'
    if (!values.category_id) errors.category_id = '카테고리를 선택해 주세요.'
    if (!values.condition) errors.condition = '물품 상태를 선택해 주세요.'
    if (!values.daily_price) {
      errors.daily_price = '1일 대여 요금을 입력해 주세요.'
    } else if (!/^[1-9]\d*$/.test(values.daily_price)) {
      errors.daily_price = '1 이상의 정수를 입력해 주세요.'
    }
    if (!values.description.trim()) errors.description = '상세 설명을 입력해 주세요.'
    if (!imageFile) errors.image = '물품 이미지를 선택해 주세요.'
    setFieldErrors(errors)
    return Object.keys(errors).length === 0
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (isSubmitting) return
    setFormError(null)
    setSuccessMessage(null)
    if (!validate() || !imageFile) return
    const file = imageFile

    setIsSubmitting(true)
    try {
      const { supabaseClient } = await import('../lib/supabseClient')
      const {
        data: { user: currentUser },
        error: authError,
      } = await supabaseClient.auth.getUser()
      if (authError) throw new Error(`로그인 정보를 확인하지 못했습니다: ${getAuthErrorMessage(authError)}`)
      if (!currentUser) {
        setFormError('물품 등록은 로그인 후 이용할 수 있습니다.')
        return
      }

      const safeFileName = file.name.replace(/[^\w.-]/g, '_')
      const storagePath = `${currentUser.id}/${crypto.randomUUID()}_${safeFileName}`
      const { error: uploadError } = await supabaseClient.storage
        .from(STORAGE_BUCKET_NAME)
        .upload(storagePath, file, { contentType: file.type })
      if (uploadError) {
        throw new Error(`이미지 업로드에 실패했습니다: ${uploadError.message}`)
      }

      const {
        data: { publicUrl },
      } = supabaseClient.storage.from(STORAGE_BUCKET_NAME).getPublicUrl(storagePath)
      const itemId = crypto.randomUUID()
      const itemName = values.item_name.trim()
      const description = values.description.trim()
      const dailyPrice = Number(values.daily_price)
      const { error: labItemError } = await supabaseClient
        .from('lab_items')
        .insert({
          id: itemId,
          owner_id: currentUser.id,
          item_name: itemName,
          category: mapToLabCategory(values.category_id),
          condition: values.condition,
          daily_price: dailyPrice,
          description,
          image_url: publicUrl,
        })

      if (labItemError) {
        throw new Error(`대여용 물품 저장에 실패했습니다: ${labItemError.message}`)
      }

      const { error: insertError } = await supabaseClient.from('rental_items').insert({
        item_id: itemId,
        item_name: itemName,
        category_id: values.category_id,
        description,
        condition: values.condition,
        daily_price: dailyPrice,
        image_url: publicUrl,
        user_id: currentUser.id,
      })
      if (insertError) {
        const { error: rollbackError } = await supabaseClient
          .from('lab_items')
          .delete()
          .eq('id', itemId)
          .eq('owner_id', currentUser.id)
        if (rollbackError) {
          throw new Error(
            `물품 저장에 실패했습니다: ${insertError.message}. 대여용 물품 롤백도 실패했습니다: ${rollbackError.message}`,
          )
        }
        throw new Error(`물품 저장에 실패했습니다: ${insertError.message}`)
      }

      setSuccessMessage('물품이 성공적으로 등록되었습니다. 목록으로 이동합니다.')
      window.setTimeout(() => navigate('/#items'), 900)
    } catch (error) {
      setFormError(
        error instanceof Error
          ? error.message
          : '물품 등록 중 오류가 발생했습니다. 다시 시도해 주세요.',
      )
    } finally {
      setIsSubmitting(false)
    }
  }

  const updateValue = (field: keyof FormValues, value: string) => {
    setValues((current) => ({ ...current, [field]: value }))
    setFieldErrors((current) => ({ ...current, [field]: undefined }))
  }

  return (
    <>
      <Header />
      <main className="register-page">
        <div className="register-inner">
          <header className="register-heading">
            <p className="section-eyebrow">SHARE WITH NEIGHBORS</p>
            <h1 className="recommendations-title">물품 등록</h1>
            <p>이웃과 함께 나누고 싶은 물품 정보를 입력해 주세요.</p>
          </header>

          {isAuthLoading ? (
            <p className="register-auth-message" role="status">
              로그인 정보를 확인하는 중...
            </p>
          ) : !user ? (
            <section className="register-auth-message" aria-labelledby="register-login-title">
              <h2 id="register-login-title">로그인이 필요합니다</h2>
              <p>물품 등록은 로그인 후 이용할 수 있습니다.</p>
              <Link className="register-primary-button" to="/auth">
                로그인하기
              </Link>
            </section>
          ) : (
            <form className="register-form-card" onSubmit={handleSubmit} noValidate>
              <div className="register-field">
                <span className="register-label">물품 이미지</span>
                <label className="register-image-dropzone" htmlFor="item-image">
                  {imagePreview ? (
                    <img src={imagePreview} alt="선택한 물품 미리보기" />
                  ) : (
                    <>
                      <span className="register-image-icon" aria-hidden="true">＋</span>
                      <span>이미지를 선택해 주세요</span>
                      <span className="register-field-hint">이미지 파일 (JPG, PNG 등)</span>
                    </>
                  )}
                  <input
                    id="item-image"
                    type="file"
                    accept="image/*"
                    onChange={handleImageChange}
                    aria-invalid={Boolean(fieldErrors.image)}
                    aria-describedby={fieldErrors.image ? 'item-image-error' : undefined}
                  />
                </label>
                {fieldErrors.image && (
                  <p className="register-field-error" id="item-image-error" role="alert">
                    {fieldErrors.image}
                  </p>
                )}
              </div>

              <div className="register-field">
                <label className="register-label" htmlFor="item-name">물품명</label>
                <input
                  className="register-input"
                  id="item-name"
                  value={values.item_name}
                  onChange={(event) => updateValue('item_name', event.target.value)}
                  aria-invalid={Boolean(fieldErrors.item_name)}
                  aria-describedby={fieldErrors.item_name ? 'item-name-error' : undefined}
                />
                {fieldErrors.item_name && <p className="register-field-error" id="item-name-error">{fieldErrors.item_name}</p>}
              </div>

              <div className="register-field">
                <label className="register-label" htmlFor="item-category">카테고리</label>
                <select
                  className="register-input"
                  id="item-category"
                  value={values.category_id}
                  onChange={(event) => updateValue('category_id', event.target.value)}
                  aria-invalid={Boolean(fieldErrors.category_id)}
                  aria-describedby={fieldErrors.category_id ? 'item-category-error' : undefined}
                >
                  <option value="">카테고리를 선택해 주세요</option>
                  {categoryOptions.map((option) => (
                    <option key={option.value} value={option.value}>{option.label}</option>
                  ))}
                </select>
                {fieldErrors.category_id && <p className="register-field-error" id="item-category-error">{fieldErrors.category_id}</p>}
              </div>

              <div className="register-field">
                <label className="register-label" htmlFor="item-condition">물품 상태</label>
                <select
                  className="register-input"
                  id="item-condition"
                  value={values.condition}
                  onChange={(event) => updateValue('condition', event.target.value)}
                  aria-invalid={Boolean(fieldErrors.condition)}
                  aria-describedby={fieldErrors.condition ? 'item-condition-error' : undefined}
                >
                  <option value="">상태를 선택해 주세요</option>
                  {conditionOptions.map((condition) => (
                    <option key={condition} value={condition}>{condition}</option>
                  ))}
                </select>
                {fieldErrors.condition && <p className="register-field-error" id="item-condition-error">{fieldErrors.condition}</p>}
              </div>

              <div className="register-field">
                <label className="register-label" htmlFor="item-price">1일 대여 요금</label>
                <div className="register-price-input">
                  <input
                    className="register-input"
                    id="item-price"
                    type="number"
                    min="1"
                    step="1"
                    inputMode="numeric"
                    value={values.daily_price}
                    onChange={(event) => updateValue('daily_price', event.target.value)}
                    aria-invalid={Boolean(fieldErrors.daily_price)}
                    aria-describedby={fieldErrors.daily_price ? 'item-price-error' : undefined}
                  />
                  <span>원 / 일</span>
                </div>
                {fieldErrors.daily_price && <p className="register-field-error" id="item-price-error">{fieldErrors.daily_price}</p>}
              </div>

              <div className="register-field">
                <label className="register-label" htmlFor="item-description">상세 설명</label>
                <textarea
                  className="register-input register-textarea"
                  id="item-description"
                  rows={5}
                  value={values.description}
                  onChange={(event) => updateValue('description', event.target.value)}
                  aria-invalid={Boolean(fieldErrors.description)}
                  aria-describedby={fieldErrors.description ? 'item-description-error' : undefined}
                />
                {fieldErrors.description && <p className="register-field-error" id="item-description-error">{fieldErrors.description}</p>}
              </div>

              {formError && <p className="register-form-message is-error" role="alert">{formError}</p>}
              {successMessage && <p className="register-form-message is-success" role="status">{successMessage}</p>}

              <div className="register-actions">
                <Link className="register-cancel-button" to="/#items">취소(목록으로)</Link>
                <button className="register-primary-button" type="submit" disabled={isSubmitting}>
                  {isSubmitting ? '등록 중...' : '물품 등록하기'}
                </button>
              </div>
            </form>
          )}
        </div>
      </main>
      <Footer />
    </>
  )
}
