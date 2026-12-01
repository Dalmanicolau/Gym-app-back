import mongoose from 'mongoose';

export const ROLES = ['admin', 'recepcion', 'kiosco'];

const userSchema = new mongoose.Schema({
    username: { type: String, required: true, trim: true },
    password: { type: String, required: true },
    // admin: puede todo. recepcion: cobra y registra, pero no anula pagos, no borra
    // socios, no cambia precios ni maneja usuarios. kiosco: solo la pantalla de ingreso
    // de socios (para dejar en un monitor aparte). Los usuarios viejos quedan como admin.
    role: { type: String, enum: ROLES, default: 'admin' },
}, { timestamps: true });

const User = mongoose.model('User', userSchema);
export default User;
