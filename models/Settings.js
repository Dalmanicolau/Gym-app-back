import mongoose from 'mongoose';

// Configuración general del gimnasio (un único documento).
const settingsSchema = new mongoose.Schema({
  key: { type: String, default: 'general', unique: true },
  // Nombre que aparece en los comprobantes, los mensajes de WhatsApp y la pantalla de ingreso.
  gymName: { type: String, trim: true, default: 'Physical Fitness' },
  // Si un plan venció hace esta cantidad de días o menos, al cobrar se continúa desde el vencimiento anterior.
  graceDays: { type: Number, default: 30, min: 0, max: 90 },
}, { timestamps: true });

const Settings = mongoose.model('Settings', settingsSchema);
export default Settings;
