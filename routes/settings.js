import express from 'express';
import { getSettings, updateSettings } from '../utils/settings.js';
import { requireAdmin } from '../middleware/auth.js';

const router = express.Router();

router.get('/', async (req, res) => {
  try {
    res.status(200).json(await getSettings());
  } catch (error) {
    console.error('Error al obtener la configuración:', error);
    res.status(500).json({ message: 'Error al obtener la configuración' });
  }
});

router.put('/', requireAdmin, async (req, res) => {
  try {
    const changes = {};
    if (req.body.gymName !== undefined) {
      const gymName = String(req.body.gymName || '').trim();
      if (gymName.length < 2 || gymName.length > 60) {
        return res.status(422).json({ message: 'El nombre del gimnasio debe tener entre 2 y 60 caracteres.' });
      }
      changes.gymName = gymName;
    }
    if (req.body.graceDays !== undefined) {
      const graceDays = Number(req.body.graceDays);
      if (!Number.isInteger(graceDays) || graceDays < 0 || graceDays > 90) {
        return res.status(422).json({ message: 'Los días de tolerancia deben ser un número entero entre 0 y 90.' });
      }
      changes.graceDays = graceDays;
    }
    res.status(200).json(await updateSettings(changes));
  } catch (error) {
    console.error('Error al guardar la configuración:', error);
    res.status(500).json({ message: 'Error al guardar la configuración' });
  }
});

export default router;
