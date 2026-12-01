import express from 'express';
import moment from 'moment-timezone';
import Member from '../models/Members.js';
import Attendance from '../models/Attendance.js';
import { planStatus, todayAR, todayStringAR, toDateOnly, TIMEZONE } from '../utils/dates.js';
import { daysUntilBirthday } from '../utils/notifications.js';
import { getSettings } from '../utils/settings.js';

// Pantalla de ingreso para que el socio registre su llegada solo, en un monitor aparte.
// Devuelve lo mínimo indispensable: nunca celular, email, DNI ni montos.
const router = express.Router();
const DAY_MS = 24 * 60 * 60 * 1000;
const escapeRegex = (text) => String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const firstName = (name) => String(name || '').trim().split(/\s+/)[0] || '';
// "Ana Gómez" -> "Ana G." para listar coincidencias sin mostrar nombres completos.
const shortName = (name) => {
  const parts = String(name || '').trim().split(/\s+/);
  return parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1][0]}.` : parts[0];
};

router.get('/info', async (req, res) => {
  try {
    const { gymName } = await getSettings();
    res.status(200).json({ gymName });
  } catch (error) {
    res.status(500).json({ message: 'Error al obtener los datos' });
  }
});

// Body: { q: 'DNI o nombre' } o { memberId } (cuando eligió de una lista de coincidencias)
router.post('/checkin', async (req, res) => {
  try {
    let member = null;
    const fields = 'name birthday plan';

    if (req.body.memberId) {
      if (!/^[a-f\d]{24}$/i.test(String(req.body.memberId))) return res.status(400).json({ message: 'Socio inválido.' });
      member = await Member.findById(req.body.memberId, fields).lean();
    } else {
      const q = String(req.body.q || '').trim();
      const digits = q.replace(/[.\s-]/g, '');
      if (/^\d+$/.test(digits)) {
        if (digits.length < 6) return res.status(422).json({ message: 'Ingresá tu DNI completo.' });
        member = await Member.findOne({ dni: digits }, fields).lean();
        if (!member) return res.status(404).json({ message: 'No encontramos ese DNI. Acercate a recepción.' });
      } else {
        if (q.length < 3) return res.status(422).json({ message: 'Escribí al menos 3 letras de tu nombre, o tu DNI.' });
        const matches = await Member.find({ name: { $regex: escapeRegex(q), $options: 'i' } }, fields)
          .sort({ name: 1 })
          .limit(7)
          .lean();
        if (matches.length === 0) return res.status(404).json({ message: 'No encontramos a nadie con ese nombre. Probá con tu DNI.' });
        if (matches.length > 6) {
          return res.status(422).json({ message: 'Hay muchos socios con ese nombre. Escribí nombre y apellido, o tu DNI.' });
        }
        if (matches.length > 1) {
          return res.status(200).json({ choose: matches.map((m) => ({ _id: m._id, name: shortName(m.name) })) });
        }
        member = matches[0];
      }
    }
    if (!member) return res.status(404).json({ message: 'Socio no encontrado. Acercate a recepción.' });

    const status = planStatus(member.plan);
    const exp = toDateOnly(member.plan?.expirationDate);
    const daysLeft = exp && member.plan?.lastRenewalDate ? Math.round((exp - todayAR()) / DAY_MS) : null;
    const day = todayStringAR();

    const previous = await Attendance.findOne({ member: member._id, day }).sort({ date: 1 }).lean();
    if (!previous) {
      // Se registra siempre (aunque esté vencido) y queda marcado para que recepción lo vea.
      await Attendance.create({
        member: member._id,
        memberName: member.name,
        date: new Date(),
        day,
        expired: status === 'vencido' || status === 'sin-pago',
      });
    }

    res.status(200).json({
      result: {
        firstName: firstName(member.name),
        status,
        expirationDate: status === 'sin-pago' ? null : member.plan?.expirationDate,
        daysLeft,
        birthday: daysUntilBirthday(member.birthday) === 0,
        alreadyAt: previous ? moment(previous.date).tz(TIMEZONE).format('HH:mm') : null,
      },
    });
  } catch (error) {
    console.error('Error en la pantalla de ingreso:', error);
    res.status(500).json({ message: 'Ocurrió un error. Acercate a recepción.' });
  }
});

export default router;
