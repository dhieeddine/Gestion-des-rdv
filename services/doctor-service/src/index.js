const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const mongoose = require('mongoose');
const { body, param, query, validationResult } = require('express-validator');
const { 
  format, 
  addMinutes, 
  parseISO, 
  eachDayOfInterval,
  getDay
} = require('date-fns');

const app = express();
const PORT = process.env.PORT || 3002;

// ===========================================
// DATABASE CONNECTION (MongoDB)
// ===========================================
const MONGODB_URL = process.env.MONGODB_URL || 'mongodb://localhost:27017/medicare';

mongoose.connect(MONGODB_URL)
  .then(() => console.log('✅ Connected to MongoDB'))
  .catch(err => {
    console.error('MongoDB connection error:', err);
    process.exit(1);
  });

// ===========================================
// MODELS
// ===========================================
const userSchema = new mongoose.Schema({
  email: { type: String, required: true, unique: true, lowercase: true },
  passwordHash: { type: String, required: true },
  role: { type: String, enum: ['patient', 'doctor', 'admin'], required: true },
  firstName: { type: String, required: true },
  lastName: { type: String, required: true },
  phone: String,
  createdAt: { type: Date, default: Date.now }
});
const User = mongoose.model('User', userSchema);

const doctorSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  specialty: { type: String, required: true },
  licenseNumber: { type: String, required: true },
  bio: String,
  consultationDuration: { type: Number, default: 30 },
  consultationFee: { type: Number, default: 50 },
  createdAt: { type: Date, default: Date.now }
});
const Doctor = mongoose.model('Doctor', doctorSchema);

const availabilitySchema = new mongoose.Schema({
  doctorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Doctor', required: true },
  dayOfWeek: { type: Number, min: 0, max: 6, required: true },
  startTime: { type: String, required: true },
  endTime: { type: String, required: true },
  isActive: { type: Boolean, default: true }
});
availabilitySchema.index({ doctorId: 1, dayOfWeek: 1, startTime: 1 }, { unique: true });
const DoctorAvailability = mongoose.model('DoctorAvailability', availabilitySchema);

const appointmentSchema = new mongoose.Schema({
  patientId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  doctorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Doctor', required: true },
  scheduledAt: { type: Date, required: true },
  duration: { type: Number, default: 30 },
  status: { type: String, enum: ['pending', 'confirmed', 'cancelled', 'completed', 'no_show'], default: 'pending' },
  reason: String,
  createdAt: { type: Date, default: Date.now }
});
const Appointment = mongoose.model('Appointment', appointmentSchema);

// ===========================================
// MIDDLEWARE
// ===========================================
app.use(helmet());
app.use(cors());
app.use(express.json());

// ===========================================
// HEALTH CHECK
// ===========================================
app.get('/health', (req, res) => {
  res.json({ status: 'ok', service: 'doctor-service', timestamp: new Date().toISOString() });
});

// ===========================================
// DOCTOR ROUTES
// ===========================================

/**
 * GET /api/doctors/specialties
 * Get list of all specialties
 */
app.get('/api/doctors/specialties', async (req, res) => {
  try {
    const specialties = await Doctor.aggregate([
      { $group: { _id: '$specialty', doctor_count: { $sum: 1 } } },
      { $project: { specialty: '$_id', doctor_count: 1, _id: 0 } },
      { $sort: { specialty: 1 } }
    ]);

    res.json(specialties);
  } catch (error) {
    console.error('Get specialties error:', error);
    res.status(500).json({ error: 'Failed to fetch specialties' });
  }
});

/**
 * GET /api/doctors
 * List all doctors with optional filters
 */
app.get('/api/doctors', [
  query('specialty').optional().trim().escape(),
  query('page').optional().isInt({ min: 1 }).toInt(),
  query('limit').optional().isInt({ min: 1, max: 50 }).toInt()
], async (req, res) => {
  try {
    const { specialty, page = 1, limit = 20 } = req.query;
    const skip = (page - 1) * limit;

    let filter = {};
    if (specialty) {
      filter.specialty = new RegExp(specialty, 'i');
    }

    const doctors = await Doctor.find(filter)
      .populate('userId', 'firstName lastName email phone')
      .skip(skip)
      .limit(limit);

    const total = await Doctor.countDocuments(filter);

    const response = {
      doctors: doctors.map(formatDoctor),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit)
      }
    };

    res.json(response);
  } catch (error) {
    console.error('List doctors error:', error);
    res.status(500).json({ error: 'Failed to fetch doctors' });
  }
});

/**
 * GET /api/doctors/:id
 * Get doctor details by ID
 */
app.get('/api/doctors/:id', [
  param('id').isMongoId()
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { id } = req.params;

    const doctor = await Doctor.findById(id).populate('userId', 'firstName lastName email phone');
    if (!doctor) {
      return res.status(404).json({ error: 'Doctor not found' });
    }

    res.json(formatDoctor(doctor));
  } catch (error) {
    console.error('Get doctor error:', error);
    res.status(500).json({ error: 'Failed to fetch doctor' });
  }
});

/**
 * GET /api/doctors/:id/availabilities
 * Get doctor's weekly availability schedule
 */
app.get('/api/doctors/:id/availabilities', [
  param('id').isMongoId()
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { id } = req.params;

    const availabilities = await DoctorAvailability.find({ 
      doctorId: id, 
      isActive: true 
    }).sort({ dayOfWeek: 1, startTime: 1 });

    const response = availabilities.map(a => ({
      id: a._id,
      dayOfWeek: a.dayOfWeek,
      dayName: getDayName(a.dayOfWeek),
      startTime: a.startTime,
      endTime: a.endTime
    }));

    res.json(response);
  } catch (error) {
    console.error('Get availabilities error:', error);
    res.status(500).json({ error: 'Failed to fetch availabilities' });
  }
});

/**
 * GET /api/doctors/:id/slots
 * Get available time slots for a specific date range
 */
app.get('/api/doctors/:id/slots', [
  param('id').isMongoId(),
  query('startDate').isISO8601(),
  query('endDate').isISO8601()
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { id } = req.params;
    const { startDate, endDate } = req.query;

    // Get doctor info
    const doctor = await Doctor.findById(id);
    if (!doctor) {
      return res.status(404).json({ error: 'Doctor not found' });
    }

    const slotDuration = doctor.consultationDuration || 30;

    // Get weekly availabilities
    const availabilities = await DoctorAvailability.find({ 
      doctorId: id, 
      isActive: true 
    });

    // Get existing appointments in the date range
    const appointments = await Appointment.find({
      doctorId: id,
      scheduledAt: { $gte: new Date(startDate), $lte: new Date(endDate) },
      status: { $ne: 'cancelled' }
    });

    const bookedSlots = appointments.map(apt => ({
      start: new Date(apt.scheduledAt),
      end: addMinutes(new Date(apt.scheduledAt), apt.duration)
    }));

    // Generate available slots
    const slots = [];
    const days = eachDayOfInterval({
      start: parseISO(startDate),
      end: parseISO(endDate)
    });

    for (const day of days) {
      const dayOfWeek = getDay(day);
      const dayAvailabilities = availabilities.filter(a => a.dayOfWeek === dayOfWeek);

      for (const availability of dayAvailabilities) {
        const [startHour, startMin] = availability.startTime.split(':').map(Number);
        const [endHour, endMin] = availability.endTime.split(':').map(Number);

        let slotStart = new Date(day);
        slotStart.setHours(startHour, startMin, 0, 0);

        const dayEnd = new Date(day);
        dayEnd.setHours(endHour, endMin, 0, 0);

        while (slotStart < dayEnd) {
          const slotEnd = addMinutes(slotStart, slotDuration);
          
          // Check if slot overlaps with any booked appointment
          const isBooked = bookedSlots.some(booked => 
            (slotStart >= booked.start && slotStart < booked.end) ||
            (slotEnd > booked.start && slotEnd <= booked.end)
          );

          // Only add future slots
          if (!isBooked && slotStart > new Date()) {
            slots.push({
              date: format(slotStart, 'yyyy-MM-dd'),
              startTime: format(slotStart, 'HH:mm'),
              endTime: format(slotEnd, 'HH:mm'),
              datetime: slotStart.toISOString(),
              available: true
            });
          }

          slotStart = slotEnd;
        }
      }
    }

    const response = {
      doctorId: id,
      slotDuration,
      dateRange: { startDate, endDate },
      slots,
      totalSlots: slots.length
    };

    res.json(response);
  } catch (error) {
    console.error('Get slots error:', error);
    res.status(500).json({ error: 'Failed to fetch available slots' });
  }
});

/**
 * POST /api/doctors/:id/availabilities
 * Set doctor availability (for doctors only)
 */
app.post('/api/doctors/:id/availabilities', [
  param('id').isMongoId(),
  body('dayOfWeek').isInt({ min: 0, max: 6 }),
  body('startTime').matches(/^([01]\d|2[0-3]):([0-5]\d)$/),
  body('endTime').matches(/^([01]\d|2[0-3]):([0-5]\d)$/)
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { id } = req.params;
    const { dayOfWeek, startTime, endTime } = req.body;

    // Validate time range
    if (startTime >= endTime) {
      return res.status(400).json({ error: 'Start time must be before end time' });
    }

    // Upsert availability
    const availability = await DoctorAvailability.findOneAndUpdate(
      { doctorId: id, dayOfWeek, startTime },
      { doctorId: id, dayOfWeek, startTime, endTime, isActive: true },
      { upsert: true, new: true }
    );

    res.status(201).json({
      message: 'Availability set successfully',
      availability: {
        id: availability._id,
        dayOfWeek: availability.dayOfWeek,
        dayName: getDayName(availability.dayOfWeek),
        startTime: availability.startTime,
        endTime: availability.endTime
      }
    });
  } catch (error) {
    console.error('Set availability error:', error);
    res.status(500).json({ error: 'Failed to set availability' });
  }
});

/**
 * DELETE /api/doctors/:id/availabilities/:availabilityId
 * Remove a specific availability
 */
app.delete('/api/doctors/:id/availabilities/:availabilityId', [
  param('id').isMongoId(),
  param('availabilityId').isMongoId()
], async (req, res) => {
  try {
    const { id, availabilityId } = req.params;

    await DoctorAvailability.findOneAndUpdate(
      { _id: availabilityId, doctorId: id },
      { isActive: false }
    );

    res.json({ message: 'Availability removed successfully' });
  } catch (error) {
    console.error('Delete availability error:', error);
    res.status(500).json({ error: 'Failed to remove availability' });
  }
});

// ===========================================
// HELPER FUNCTIONS
// ===========================================
function formatDoctor(doc) {
  if (!doc) return null;
  const user = doc.userId;
  return {
    id: doc._id,
    firstName: user?.firstName,
    lastName: user?.lastName,
    fullName: user ? `Dr. ${user.firstName} ${user.lastName}` : null,
    email: user?.email,
    phone: user?.phone,
    specialty: doc.specialty,
    licenseNumber: doc.licenseNumber,
    bio: doc.bio,
    consultationDuration: doc.consultationDuration,
    consultationFee: doc.consultationFee
  };
}

function getDayName(dayOfWeek) {
  const days = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];
  return days[dayOfWeek];
}

// ===========================================
// START SERVER
// ===========================================
app.listen(PORT, () => {
  console.log(`👨‍⚕️ Doctor Service running on port ${PORT}`);
});

module.exports = app;
