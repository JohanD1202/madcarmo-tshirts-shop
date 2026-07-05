'use client'

import { createClient } from '@/lib/supabase/client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Upload, Plus, X } from 'lucide-react'

const SIZES = ['S', 'M', 'L', 'XL', 'XXL']
const COLORS = ['Negro', 'Blanco', 'Gris', 'Azul', 'Rojo']

export default function NuevaCamisetaPage() {
  const supabase = createClient()
  const router = useRouter()

  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [price, setPrice] = useState('')
  const [selectedSizes, setSelectedSizes] = useState<string[]>([])
  const [selectedColor, setSelectedColor] = useState('')
  const [imageFile, setImageFile] = useState<File | null>(null)
  const [imagePreview, setImagePreview] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  function handleImage(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    setImageFile(file)
    setImagePreview(URL.createObjectURL(file))
  }

  function toggleSize(size: string) {
    setSelectedSizes(prev =>
      prev.includes(size) ? prev.filter(s => s !== size) : [...prev, size]
    )
  }

  async function handleSubmit() {
    
    if (!name) return setError('El nombre es requerido')
    if (!price) return setError('El precio es requerido')
    if (!selectedColor) return setError('Selecciona un color')
    if (selectedSizes.length === 0) return setError('Selecciona al menos una talla')
    if (!imageFile) return setError('Sube una imagen')

    setLoading(true)
    setError('')

    try {
      // 1. Subir imagen a Storage
      const ext = imageFile.name.split('.').pop()
      const fileName = `tshirts/artists/${Date.now()}.${ext}`
      const { error: uploadError } = await supabase.storage
        .from('images')
        .upload(fileName, imageFile)

      if (uploadError) throw uploadError

      const { data: { publicUrl } } = supabase.storage
        .from('images')
        .getPublicUrl(fileName)

      // 2. Insertar camiseta
      const { data: tshirt, error: tshirtError } = await supabase
        .from('tshirt')
        .insert({ name, description, price: Number(price) })
        .select()
        .single()

      if (tshirtError) throw tshirtError

      // 3. Insertar imagen
      const { error: imageError } = await supabase
        .from('image')
        .insert({ tshirt_id: tshirt.id, url: publicUrl, sequence: 0 })

      if (imageError) throw imageError

      // 4. Insertar variantes (una por cada talla del color seleccionado)
      const variants = selectedSizes.map(size => ({
        tshirt_id: tshirt.id,
        color: selectedColor,
        size,
        available: true,
      }))

      const { error: variantsError } = await supabase
        .from('tshirt_variants')
        .insert(variants)

      if (variantsError) throw variantsError

      router.push('/admin/camisetas')
      router.refresh()

    } catch (err: unknown) {
      setError((err as Error).message ?? 'Ocurrió un error')
      setLoading(false)
    }
  }

  return (
    <div className="max-w-2xl">
      <h1 className="text-2xl font-semibold mb-8">Nueva camiseta</h1>

      {error && (
        <p className="text-red-500 text-sm bg-red-50 p-3 rounded-lg mb-6">{error}</p>
      )}

      <div className="bg-white rounded-2xl border p-6 flex flex-col gap-6">

        {/* Imagen */}
        <div>
          <label className="block text-sm font-medium mb-2">Imagen</label>
          <label className="cursor-pointer">
            {imagePreview ? (
              <div className="relative w-40 h-40">
                <img src={imagePreview} className="w-40 h-40 object-cover rounded-xl" />
                <button
                  onClick={(e) => { e.preventDefault(); setImageFile(null); setImagePreview(null) }}
                  className="absolute -top-2 -right-2 bg-black text-white rounded-full p-1"
                >
                  <X size={12} />
                </button>
              </div>
            ) : (
              <div className="w-40 h-40 border-2 border-dashed border-gray-300 rounded-xl flex flex-col items-center justify-center gap-2 text-gray-400 hover:border-black hover:text-black transition">
                <Upload size={24} />
                <span className="text-xs">Subir imagen</span>
              </div>
            )}
            <input type="file" accept="image/*" onChange={handleImage} className="hidden" />
          </label>
        </div>

        {/* Nombre */}
        <div>
          <label className="block text-sm font-medium mb-2">Nombre</label>
          <input
            type="text"
            value={name}
            onChange={e => setName(e.target.value)}
            placeholder="Ej: Camiseta Negra The Warning"
            className="w-full border rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black text-sm"
          />
        </div>

        {/* Descripción */}
        <div>
          <label className="block text-sm font-medium mb-2">Descripción</label>
          <textarea
            value={description}
            onChange={e => setDescription(e.target.value)}
            placeholder="Descripción de la camiseta..."
            rows={3}
            className="w-full border rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black text-sm resize-none"
          />
        </div>

        {/* Precio */}
        <div>
          <label className="block text-sm font-medium mb-2">Precio (COP)</label>
          <input
            type="number"
            value={price}
            onChange={e => setPrice(e.target.value)}
            placeholder="Ej: 79900"
            className="w-full border rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black text-sm"
          />
        </div>

        {/* Color */}
        <div>
          <label className="block text-sm font-medium mb-2">Color</label>
          <div className="flex gap-2 flex-wrap">
            {COLORS.map(color => (
              <button
                key={color}
                onClick={() => setSelectedColor(color)}
                className={`px-4 py-2 rounded-lg text-sm border transition
                  ${selectedColor === color
                    ? 'bg-black text-white border-black'
                    : 'border-gray-300 hover:border-black'}`}
              >
                {color}
              </button>
            ))}
          </div>
        </div>

        {/* Tallas */}
        <div>
          <label className="block text-sm font-medium mb-2">Tallas disponibles</label>
          <div className="flex gap-2">
            {SIZES.map(size => (
              <button
                key={size}
                onClick={() => toggleSize(size)}
                className={`w-12 h-12 rounded-lg text-sm border transition
                  ${selectedSizes.includes(size)
                    ? 'bg-black text-white border-black'
                    : 'border-gray-300 hover:border-black'}`}
              >
                {size}
              </button>
            ))}
          </div>
        </div>

        {/* Botón */}
        <button
          onClick={handleSubmit}
          disabled={loading}
          className="w-full bg-black text-white py-3 rounded-lg hover:bg-gray-800 transition disabled:opacity-50 text-sm font-medium"
        >
          {loading ? 'Guardando...' : 'Guardar camiseta'}
        </button>

      </div>
    </div>
  )
}