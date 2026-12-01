import React, { useState } from 'react';
import { BrandType } from '../types';
import { extractBrand } from '../utils/evaluationHelpers';
import { X, Save, Pencil } from 'lucide-react';

export interface AudioItemEditableFields {
  name: string;
  storeName: string;
  seller: string;
  city: string;
  recordingDate: string;
  brand: BrandType;
}

interface EditAudioItemModalProps {
  initial: AudioItemEditableFields;
  /** true si la grabación ya fue auditada: los cambios también se aplican a su ficha. */
  alreadyAudited: boolean;
  onSave: (values: AudioItemEditableFields) => void;
  onClose: () => void;
}

const BRANDS: BrandType[] = ['IVOO', 'DAKA', 'DAMASCO', 'MULTIMAX', 'OTRA'];

export const EditAudioItemModal: React.FC<EditAudioItemModalProps> = ({
  initial,
  alreadyAudited,
  onSave,
  onClose,
}) => {
  const [name, setName] = useState(initial.name);
  const [storeName, setStoreName] = useState(initial.storeName);
  const [seller, setSeller] = useState(initial.seller);
  const [city, setCity] = useState(initial.city);
  const [recordingDate, setRecordingDate] = useState(initial.recordingDate);
  const [brand, setBrand] = useState<BrandType>(initial.brand);
  const [brandTouched, setBrandTouched] = useState(false);

  // Si cambias el nombre de la tienda y no tocaste la marca a mano, la marca se ajusta sola
  // (ej. escribes "DAKA Centro" → marca DAKA).
  const handleStoreNameChange = (value: string) => {
    setStoreName(value);
    if (!brandTouched) setBrand(extractBrand(value).brand);
  };

  const canSave = storeName.trim().length > 0;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSave) return;
    onSave({
      name: name.trim() || initial.name,
      storeName: storeName.trim(),
      seller: seller.trim(),
      city: city.trim() || initial.city,
      recordingDate: recordingDate.trim() || initial.recordingDate,
      brand,
    });
  };

  const inputClass =
    'w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-lime-400 focus:border-lime-500';
  const labelClass = 'block text-xs font-bold text-slate-600 mb-1';

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Editar datos de la grabación"
    >
      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-2xl max-w-lg w-full shadow-2xl border border-slate-200 overflow-hidden my-auto"
      >
        <div className="bg-slate-900 text-white p-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-lime-400 text-slate-950">
              <Pencil className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-bold text-base text-white">Editar datos de la grabación</h3>
              <p className="text-xs text-slate-400">
                Lo que escribas aquí tiene prioridad sobre lo que detecte la IA.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div>
            <label htmlFor="edit-audio-store" className={labelClass}>
              Nombre de la tienda
            </label>
            <input
              id="edit-audio-store"
              value={storeName}
              onChange={(e) => handleStoreNameChange(e.target.value)}
              className={inputClass}
              autoFocus
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="edit-audio-brand" className={labelClass}>
                Marca
              </label>
              <select
                id="edit-audio-brand"
                value={brand}
                onChange={(e) => {
                  setBrand(e.target.value as BrandType);
                  setBrandTouched(true);
                }}
                className={inputClass}
              >
                {BRANDS.map((b) => (
                  <option key={b} value={b}>
                    {b === 'OTRA' ? 'Otra' : b}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="edit-audio-city" className={labelClass}>
                Sede / Ciudad
              </label>
              <input
                id="edit-audio-city"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className={inputClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="edit-audio-date" className={labelClass}>
                Fecha de la visita
              </label>
              <input
                id="edit-audio-date"
                value={recordingDate}
                onChange={(e) => setRecordingDate(e.target.value)}
                placeholder="Ej: 14 de mayo de 2026"
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="edit-audio-seller" className={labelClass}>
                Vendedor / Asesor
              </label>
              <input
                id="edit-audio-seller"
                value={seller}
                onChange={(e) => setSeller(e.target.value)}
                placeholder="Si lo dejas vacío, lo detecta la IA"
                className={inputClass}
              />
            </div>
          </div>

          <div>
            <label htmlFor="edit-audio-name" className={labelClass}>
              Nombre del archivo (solo etiqueta, no cambia el audio)
            </label>
            <input
              id="edit-audio-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={inputClass}
            />
          </div>

          {alreadyAudited && (
            <p className="text-xs text-slate-600 bg-lime-50 border border-lime-200 rounded-lg p-2.5">
              Esta grabación ya está auditada: los cambios también se aplican a su ficha y al
              reporte (el puntaje no cambia).
            </p>
          )}
        </div>

        <div className="px-5 pb-5 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg text-sm font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={!canSave}
            className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-black bg-lime-400 hover:bg-lime-300 disabled:opacity-50 text-slate-950 cursor-pointer"
          >
            <Save className="w-4 h-4" />
            <span>Guardar cambios</span>
          </button>
        </div>
      </form>
    </div>
  );
};
