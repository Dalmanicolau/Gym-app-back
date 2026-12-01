import express from 'express';
import moment from 'moment-timezone';
import Payment, { PAYMENT_METHODS } from '../models/Payment.js';
import Member from '../models/Members.js';
import Attendance from '../models/Attendance.js';
import { monthRangeAR, todayAR, TIMEZONE } from '../utils/dates.js';

const router = express.Router();
const WEEKDAYS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];

// Reporte de un mes: /api/reports/monthly?month=2026-11 (por defecto, el mes actual)
router.get('/monthly', async (req, res) => {
  try {
    const now = moment().tz(TIMEZONE);
    const match = /^(\d{4})-(\d{2})$/.exec(String(req.query.month || ''));
    const year = match ? Number(match[1]) : now.year();
    const month = match ? Number(match[2]) : now.month() + 1;
    if (month < 1 || month > 12) return res.status(400).json({ message: 'Mes inválido.' });

    const monthKey = `${year}-${String(month).padStart(2, '0')}`;
    const { start, end } = monthRangeAR(year, month);
    const previousKey = moment.utc(`${monthKey}-01`).subtract(1, 'month');
    const previous = monthRangeAR(previousKey.year(), previousKey.month() + 1);
    // Las fechas de calendario (vencimientos) se guardan como medianoche UTC.
    const calendarStart = new Date(`${monthKey}-01T00:00:00.000Z`);
    const calendarEnd = moment.utc(calendarStart).add(1, 'month').toDate();
    const today = todayAR();

    const [payments, previousIncome, newMembers, lapsed, attendances] = await Promise.all([
      Payment.find({ date: { $gte: start, $lt: end } }).populate('activity', 'name').lean(),
      Payment.aggregate([
        { $match: { date: { $gte: previous.start, $lt: previous.end }, voided: { $ne: true } } },
        { $group: { _id: null, amount: { $sum: '$amount' } } },
      ]),
      Member.find({ createdAt: { $gte: start, $lt: end } }, 'name createdAt').sort({ createdAt: 1 }).lean(),
      // Bajas: el plan venció en este mes y sigue vencido (no renovó).
      Member.find({
        'plan.lastRenewalDate': { $ne: null },
        $and: [
          { 'plan.expirationDate': { $gte: calendarStart, $lt: calendarEnd } },
          { 'plan.expirationDate': { $lt: today } },
        ],
      }, 'name cellphone plan.expirationDate').sort({ 'plan.expirationDate': 1 }).lean(),
      Attendance.find({ day: { $regex: `^${monthKey}-` } }, 'member memberName date day expired').lean(),
    ]);

    // Ingresos
    const income = { total: 0, count: 0, byMethod: {}, voidedCount: 0, voidedAmount: 0, discounts: 0, surcharges: 0, renewals: 0, firstPayments: 0 };
    PAYMENT_METHODS.forEach((m) => { income.byMethod[m] = { total: 0, count: 0 }; });
    const byActivity = new Map();
    for (const p of payments) {
      if (p.voided) {
        income.voidedCount += 1;
        income.voidedAmount += p.amount;
        continue;
      }
      income.total += p.amount;
      income.count += 1;
      const method = income.byMethod[p.method] ? p.method : 'efectivo';
      income.byMethod[method].total += p.amount;
      income.byMethod[method].count += 1;
      if (p.adjustment?.kind === 'descuento') income.discounts += p.adjustment.amount;
      if (p.adjustment?.kind === 'recargo') income.surcharges += p.adjustment.amount;
      if (p.previousLastRenewal) income.renewals += 1;
      else income.firstPayments += 1;
      const acts = (p.activity || []).filter(Boolean);
      for (const a of acts) {
        const current = byActivity.get(String(a._id)) || { name: a.name, total: 0 };
        current.total += p.amount / acts.length;
        byActivity.set(String(a._id), current);
      }
    }
    income.previousTotal = previousIncome[0]?.amount || 0;
    income.byActivity = [...byActivity.values()]
      .map((a) => ({ ...a, total: Math.round(a.total) }))
      .sort((a, b) => b.total - a.total);

    // Asistencia
    const byWeekday = WEEKDAYS.map((label) => ({ label, count: 0 }));
    const byHour = new Map();
    const byMember = new Map();
    const days = new Set();
    let expiredEntries = 0;
    for (const a of attendances) {
      byWeekday[moment.utc(a.day).day()].count += 1;
      const hour = moment(a.date).tz(TIMEZONE).hour();
      byHour.set(hour, (byHour.get(hour) || 0) + 1);
      const key = String(a.member);
      const current = byMember.get(key) || { _id: a.member, name: a.memberName, count: 0 };
      current.count += 1;
      byMember.set(key, current);
      days.add(a.day);
      if (a.expired) expiredEntries += 1;
    }
    const hours = [...byHour.keys()];
    const attendanceByHour = hours.length
      ? Array.from({ length: Math.max(...hours) - Math.min(...hours) + 1 }, (_, i) => {
          const hour = Math.min(...hours) + i;
          return { label: `${String(hour).padStart(2, '0')} h`, count: byHour.get(hour) || 0 };
        })
      : [];

    res.status(200).json({
      month: monthKey,
      income,
      members: {
        newCount: newMembers.length,
        newMembers: newMembers.slice(0, 100),
        lapsedCount: lapsed.length,
        lapsed: lapsed.slice(0, 100).map((m) => ({ _id: m._id, name: m.name, cellphone: m.cellphone, expirationDate: m.plan?.expirationDate })),
      },
      attendance: {
        total: attendances.length,
        uniqueMembers: byMember.size,
        daysWithAttendance: days.size,
        averagePerDay: days.size ? Math.round(attendances.length / days.size) : 0,
        expiredEntries,
        byWeekday: [...byWeekday.slice(1), byWeekday[0]], // de lunes a domingo
        byHour: attendanceByHour,
        topMembers: [...byMember.values()].sort((a, b) => b.count - a.count).slice(0, 10),
      },
    });
  } catch (error) {
    console.error('Error al generar el reporte mensual:', error);
    res.status(500).json({ message: 'Error al generar el reporte' });
  }
});

export default router;
