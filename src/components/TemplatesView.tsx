import React, { useState } from 'react';
import { Plus, Edit2, Trash2, Mail, MessageSquare, X, Clock, Calendar, Sparkles, Check } from 'lucide-react';
import { MessageTemplate, User } from '../types';

interface TemplatesViewProps {
  templates: MessageTemplate[];
  currentUser: User;
  onSaveTemplate: (template: MessageTemplate) => void;
  onDeleteTemplate: (id: string) => void;
}

export function TemplatesView({ templates, currentUser, onSaveTemplate, onDeleteTemplate }: TemplatesViewProps) {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<MessageTemplate | null>(null);
  const [templateToDelete, setTemplateToDelete] = useState<MessageTemplate | null>(null);
  
  const [formData, setFormData] = useState<Partial<MessageTemplate>>({
    type: 'email',
    name: '',
    subject: '',
    content: '',
    scheduledTime: '10:00',
    occurrence: 'once'
  });

  const userTemplates = templates.filter(t => t.userId === currentUser.id || t.userId === 'admin');

  const openNewTemplate = (defaultType: 'email' | 'sms' = 'sms') => {
    setEditingTemplate(null);
    setFormData({
      type: defaultType,
      name: '',
      subject: defaultType === 'email' ? 'Información relevante para tu empresa' : '',
      content: defaultType === 'email' 
        ? 'Hola {{nombre}},\n\nTe contacto desde {{empresa}} para dar seguimiento a nuestra conversación.\n\nQuedo atento a tus comentarios.\n\nSaludos,\n{{vendedor}}' 
        : 'Hola {{nombre}}, te escribe {{vendedor}}. ¿Cómo te fue revisando nuestra información para {{empresa}}?',
      scheduledTime: '10:00',
      occurrence: 'once'
    });
    setIsModalOpen(true);
  };

  const openEditTemplate = (template: MessageTemplate) => {
    setEditingTemplate(template);
    setFormData({ 
      ...template,
      scheduledTime: template.scheduledTime || '10:00',
      occurrence: template.occurrence || 'once'
    });
    setIsModalOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name || !formData.content) return;
    
    if (editingTemplate) {
      onSaveTemplate({ ...editingTemplate, ...formData } as MessageTemplate);
    } else {
      onSaveTemplate({
        ...formData,
        id: `t-${Date.now()}`,
        userId: currentUser.id
      } as MessageTemplate);
    }
    setIsModalOpen(false);
  };

  const handleInsertTag = (tag: string) => {
    setFormData(prev => ({
      ...prev,
      content: (prev.content || '') + ' ' + tag
    }));
  };

  const occurrenceLabels: Record<string, string> = {
    once: 'Una sola vez',
    daily: 'Diario',
    weekly: 'Semanal',
    monthly: 'Mensual'
  };

  return (
    <div className="p-6 md:p-8 max-w-6xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <MessageSquare className="text-indigo-600" size={24} /> Plantillas de Mensajes & Twilio
          </h1>
          <p className="text-slate-500 text-sm mt-1">
            Crea textos y correos pre-configurados con etiquetas inteligentes y horarios de ocurrencia.
          </p>
        </div>
        
        <div className="flex items-center gap-2">
          <button
            onClick={() => openNewTemplate('sms')}
            className="bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-2 rounded-lg font-medium text-xs md:text-sm flex items-center gap-1.5 transition-colors shadow-xs cursor-pointer"
          >
            <Plus size={16} />
            Plantilla SMS (Twilio)
          </button>
          <button
            onClick={() => openNewTemplate('email')}
            className="bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-2 rounded-lg font-medium text-xs md:text-sm flex items-center gap-1.5 transition-colors shadow-xs cursor-pointer"
          >
            <Plus size={16} />
            Plantilla Email (SendGrid)
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {userTemplates.map(template => (
          <div key={template.id} className="bg-white rounded-xl shadow-xs border border-slate-200 p-5 flex flex-col justify-between relative group hover:border-indigo-300 transition-all">
            <div>
              <div className="flex items-start justify-between mb-3">
                <div className="flex items-center gap-2.5">
                  {template.type === 'email' ? (
                    <div className="bg-indigo-50 text-indigo-600 p-2.5 rounded-lg border border-indigo-100">
                      <Mail size={18} />
                    </div>
                  ) : (
                    <div className="bg-emerald-50 text-emerald-600 p-2.5 rounded-lg border border-emerald-100">
                      <MessageSquare size={18} />
                    </div>
                  )}
                  <div>
                    <h3 className="font-bold text-slate-800 text-sm">{template.name}</h3>
                    <span className="text-[10px] uppercase font-bold tracking-wider text-slate-400">
                      {template.type === 'email' ? 'Twilio SendGrid Email' : 'Twilio SMS'}
                    </span>
                  </div>
                </div>
                
                <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                  <button 
                    onClick={() => openEditTemplate(template)} 
                    className="p-1.5 text-slate-400 hover:bg-slate-100 hover:text-indigo-600 rounded cursor-pointer"
                    title="Editar"
                  >
                    <Edit2 size={14} />
                  </button>
                  <button 
                    onClick={() => setTemplateToDelete(template)} 
                    className="p-1.5 text-slate-400 hover:bg-slate-100 hover:text-rose-600 rounded cursor-pointer"
                    title="Eliminar"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
              
              {template.type === 'email' && template.subject && (
                <div className="mb-2">
                  <span className="text-[11px] font-semibold text-slate-500">Asunto:</span>
                  <p className="text-xs font-semibold text-slate-800 truncate">{template.subject}</p>
                </div>
              )}
              
              <div className="text-xs text-slate-700 line-clamp-4 bg-slate-50 p-3 rounded-lg border border-slate-100 font-sans whitespace-pre-wrap">
                {template.content}
              </div>
            </div>

            <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
              <span className="flex items-center gap-1">
                <Clock size={12} className="text-slate-400" />
                {template.scheduledTime || '10:00'}
              </span>
              <span className="bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full font-medium text-[10px]">
                {occurrenceLabels[template.occurrence || 'once']}
              </span>
            </div>
          </div>
        ))}

        {userTemplates.length === 0 && (
          <div className="col-span-full py-12 text-center bg-white rounded-xl border border-dashed border-slate-300 flex flex-col items-center">
            <div className="w-12 h-12 bg-indigo-50 text-indigo-600 rounded-full flex items-center justify-center mb-3">
              <MessageSquare size={24} />
            </div>
            <h3 className="text-slate-800 font-bold mb-1">Aún no tienes plantillas</h3>
            <p className="text-slate-500 text-sm mb-4">Crea tus plantillas de correo y SMS para automatizar el contacto con clientes.</p>
            <div className="flex gap-2">
              <button 
                onClick={() => openNewTemplate('sms')} 
                className="px-4 py-2 bg-indigo-600 text-white text-xs font-semibold rounded-lg hover:bg-indigo-700 cursor-pointer"
              >
                Crear Plantilla SMS
              </button>
              <button 
                onClick={() => openNewTemplate('email')} 
                className="px-4 py-2 bg-slate-100 text-slate-700 text-xs font-semibold rounded-lg hover:bg-slate-200 cursor-pointer"
              >
                Crear Plantilla Email
              </button>
            </div>
          </div>
        )}
      </div>

      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-xs" onClick={() => setIsModalOpen(false)} />
          <form onSubmit={handleSave} className="relative bg-white w-full max-w-lg rounded-2xl shadow-xl p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center pb-2 border-b border-slate-100">
              <h2 className="text-lg font-bold text-slate-800">
                {editingTemplate ? 'Editar Plantilla' : 'Nueva Plantilla'}
              </h2>
              <button type="button" onClick={() => setIsModalOpen(false)} className="text-slate-400 hover:text-slate-600 cursor-pointer">
                <X size={20} />
              </button>
            </div>
            
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Canal de Envío</label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setFormData({ ...formData, type: 'sms' })}
                  className={`p-2.5 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer transition-all ${
                    formData.type === 'sms'
                      ? 'border-emerald-500 bg-emerald-50 text-emerald-700 ring-2 ring-emerald-500/20'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <MessageSquare size={16} /> SMS (Twilio)
                </button>
                <button
                  type="button"
                  onClick={() => setFormData({ ...formData, type: 'email' })}
                  className={`p-2.5 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer transition-all ${
                    formData.type === 'email'
                      ? 'border-indigo-500 bg-indigo-50 text-indigo-700 ring-2 ring-indigo-500/20'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <Mail size={16} /> Email (SendGrid)
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Nombre de la Plantilla (Identificador interno)</label>
              <input 
                id="template-input-name"
                type="text" 
                required
                placeholder="Ej: Saludo Inicial y Presentación"
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs outline-none focus:border-indigo-500 bg-slate-50"
                value={formData.name || ''}
                onChange={e => setFormData({ ...formData, name: e.target.value })}
              />
            </div>

            {formData.type === 'email' && (
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Asunto del Correo Electrónico</label>
                <input 
                  id="template-input-subject"
                  type="text" 
                  required
                  placeholder="Ej: Oportunidad de colaboración con {{empresa}}"
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs outline-none focus:border-indigo-500 bg-slate-50"
                  value={formData.subject || ''}
                  onChange={e => setFormData({ ...formData, subject: e.target.value })}
                />
              </div>
            )}

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-bold text-slate-700">Contenido del Mensaje</label>
                <div className="flex flex-wrap items-center gap-1">
                  <span className="text-[10px] text-slate-400">Insertar:</span>
                  {['{{nombre}}', '{{apellido}}', '{{empresa}}', '{{vendedor}}', '{{telefono}}'].map(tag => (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => handleInsertTag(tag)}
                      className="text-[10px] bg-slate-100 hover:bg-indigo-50 text-slate-700 hover:text-indigo-600 px-1.5 py-0.5 rounded cursor-pointer border border-slate-200"
                    >
                      {tag}
                    </button>
                  ))}
                </div>
              </div>
              <textarea 
                id="template-textarea-content"
                rows={5}
                required
                placeholder="Hola {{nombre}}, te contacto de parte de {{vendedor}} para..."
                className="w-full border border-slate-300 rounded-lg p-2.5 text-xs outline-none focus:border-indigo-500 bg-slate-50 resize-none font-sans"
                value={formData.content || ''}
                onChange={e => setFormData({ ...formData, content: e.target.value })}
              />
            </div>

            {/* Default Scheduling & Occurrence */}
            <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
              <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider">
                Configuración por defecto de Hora y Ocurrencia
              </label>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <span className="text-[10px] text-slate-500 block mb-1">Hora Habitual</span>
                  <input
                    type="time"
                    value={formData.scheduledTime || '10:00'}
                    onChange={e => setFormData({ ...formData, scheduledTime: e.target.value })}
                    className="w-full text-xs border border-slate-300 rounded-lg px-2 py-1.5 bg-white outline-none focus:border-indigo-500"
                  />
                </div>
                <div>
                  <span className="text-[10px] text-slate-500 block mb-1">Frecuencia / Ocurrencia</span>
                  <select
                    value={formData.occurrence || 'once'}
                    onChange={e => setFormData({ ...formData, occurrence: e.target.value as any })}
                    className="w-full text-xs border border-slate-300 rounded-lg px-2 py-1.5 bg-white outline-none focus:border-indigo-500"
                  >
                    <option value="once">Una sola vez</option>
                    <option value="daily">Diario</option>
                    <option value="weekly">Semanal</option>
                    <option value="monthly">Mensual</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 flex justify-end gap-2">
              <button 
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="px-4 py-2 text-slate-600 text-xs font-medium hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button 
                id="btn-submit-template"
                type="submit"
                disabled={!formData.name || !formData.content}
                className="px-4 py-2 bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg transition-colors shadow-xs cursor-pointer"
              >
                {editingTemplate ? 'Actualizar Plantilla' : 'Guardar Plantilla'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Confirm Delete Template Modal */}
      {templateToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div 
            className="absolute inset-0 bg-slate-900/40 backdrop-blur-xs" 
            onClick={() => setTemplateToDelete(null)} 
          />
          <div className="relative bg-white w-full max-w-sm rounded-2xl shadow-xl p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
                <Trash2 size={20} />
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="text-sm font-bold text-slate-900">Eliminar Plantilla</h3>
                <p className="text-xs text-slate-600 mt-1">
                  ¿Deseas eliminar permanentemente la plantilla <span className="font-semibold text-slate-900">"{templateToDelete.name}"</span>?
                </p>
                <p className="text-[11px] text-rose-600 mt-1">Esta acción no se puede deshacer.</p>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setTemplateToDelete(null)}
                className="text-xs font-semibold text-slate-600 hover:text-slate-800 px-3 py-2 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  onDeleteTemplate(templateToDelete.id);
                  setTemplateToDelete(null);
                }}
                className="bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold px-4 py-2 rounded-lg transition-colors flex items-center gap-1.5 shadow-xs cursor-pointer"
              >
                <Trash2 size={13} />
                Sí, eliminar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
