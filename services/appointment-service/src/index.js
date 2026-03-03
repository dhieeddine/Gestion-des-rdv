const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const mongoose = require('mongoose');
const { body, param, query, validationResult } = require('express-validator');
const { 
  parseISO, 
  addMinutes, 
  isAfter, 
  differenceInMinutes,
  format 
} = require('date-fns');

const app = express();
const PORT = process.env.PORT || 3003;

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
const DoctorAvailability = mongoose.model('DoctorAvailability', availabilitySchema);

const appointmentSchema = new mongoose.Schema({
  patientId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  doctorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Doctor', required: true },
  scheduledAt: { type: Date, required: true },
  duration: { type: Number, default: 30 },
  status: { type: String, enum: ['pending', 'confirmed', 'cancelled', 'completed', 'no_show'], default: 'pending' },
  reason: String,
  notes: String,
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now }
});
const Appointment = mongoose.model('Appointment', appointmentSchema);

// ===========================================
// MIDDLEWARE
// ===========================================
app.use(helmet());
app.use(cors());
app.use(express.json());

// Extract user info from headers (set by API Gateway)
app.use((req, res, next) => {
  req.user = {
    id: req.headers['x-user-id'],
    role: req.headers['x-user-role'],
    email: req.headers['x-user-email']
  };
  next();
});

// ===========================================
// HEALTH CHECK
// ===========================================
app.get('/health', (req, res) => {
  res.json({ 
    status: 'ok', 
    service: 'appointment-service', 
    timestamp: new Date().toISOString() 
  });
});

// ===========================================
// APPOINTMENT CONSTANTS
// ===========================================
const APPOINTMENT_STATUS = {
  PENDING: 'pending',
  CONFIRMED: 'confirmed',
  CANCELLED: 'cancelled',
  COMPLETED: 'completed',
  NO_SHOW: 'no_show'
};

const MIN_BOOKING_ADVANCE_MINUTES = 60;  // Must book at least 1 hour in advance
const MAX_BOOKING_ADVANCE_DAYS = 90;      // Can book up to 90 days in advance
const CANCELLATION_DEADLINE_MINUTES = 120; // Must cancel at least 2 hours before

// ===========================================
// APPOINTMENT ROUTES
// ===========================================

/**
 * POST /api/appointments
 * Book a new appointment
 */
app.post('/api/appointments', [
  body('doctorId').isMongoId(),
  body('scheduledAt').isISO8601(),
  body('reason').optional().trim().escape().isLength({ max: 500 })
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { doctorId, scheduledAt, reason } = req.body;
    const patientId = req.user.id;
    const scheduledDate = parseISO(scheduledAt);

    // ===========================================
    // VALIDATION 1: Check booking time constraints
    // ===========================================
    const now = new Date();
    const minutesUntilAppointment = differenceInMinutes(scheduledDate, now);

    if (minutesUntilAppointment < MIN_BOOKING_ADVANCE_MINUTES) {
      return res.status(400).json({ 
        error: 'Booking too soon',
        message: `Appointments must be booked at least ${MIN_BOOKING_ADVANCE_MINUTES} minutes in advance`
      });
    }

    const maxBookingDate = addMinutes(now, MAX_BOOKING_ADVANCE_DAYS * 24 * 60);
    if (isAfter(scheduledDate, maxBookingDate)) {
      return res.status(400).json({ 
        error: 'Booking too far in advance',
        message: `Appointments can only be booked up to ${MAX_BOOKING_ADVANCE_DAYS} days in advance`
      });
    }

    // ===========================================
    // VALIDATION 2: Verify doctor exists and get duration
    // ===========================================
    const doctor = await Doctor.findById(doctorId);
    if (!doctor) {
      return res.status(404).json({ error: 'Doctor not found' });
    }

    const duration = doctor.consultationDuration || 30;
    const appointmentEnd = addMinutes(scheduledDate, duration);

    // ===========================================
    // VALIDATION 3: Check for existing appointments in the same slot
    // ===========================================
    const conflictingAppointment = await Appointment.findOne({
      doctorId,
      status: { $ne: 'cancelled' },
      $or: [
        {
          scheduledAt: { $lte: scheduledDate },
          $expr: {
            $gt: [
              { $add: ['$scheduledAt', { $multiply: ['$duration', 60000] }] },
              scheduledDate
            ]
          }
        },
        {
          scheduledAt: { $gte: scheduledDate, $lt: appointmentEnd }
        }
      ]
    });

    if (conflictingAppointment) {
      return res.status(409).json({ 
        error: 'Slot unavailable',
        message: 'This time slot has already been booked. Please choose another time.'
      });
    }

    // ===========================================
    // VALIDATION 4: Check doctor's availability for this day/time
    // ===========================================
    const dayOfWeek = scheduledDate.getDay();
    const timeStr = format(scheduledDate, 'HH:mm');

    const availability = await DoctorAvailability.findOne({
      doctorId,
      dayOfWeek,
      startTime: { $lte: timeStr },
      endTime: { $gt: timeStr },
      isActive: true
    });

    if (!availability) {
      return res.status(400).json({ 
        error: 'Doctor unavailable',
        message: 'The doctor is not available at this time. Please check their schedule.'
      });
    }

    // ===========================================
    // VALIDATION 5: Check patient doesn't have overlapping appointment
    // ===========================================
    const patientConflict = await Appointment.findOne({
      patientId,
      status: { $ne: 'cancelled' },
      $or: [
        {
          scheduledAt: { $lte: scheduledDate },
          $expr: {
            $gt: [
              { $add: ['$scheduledAt', { $multiply: ['$duration', 60000] }] },
              scheduledDate
            ]
          }
        },
        {
          scheduledAt: { $gte: scheduledDate, $lt: appointmentEnd }
        }
      ]
    });

    if (patientConflict) {
      return res.status(409).json({ 
        error: 'Conflicting appointment',
        message: 'You already have an appointment at this time.'
      });
    }

    // ===========================================
    // CREATE APPOINTMENT
    // ===========================================
    const appointment = new Appointment({
      patientId,
      doctorId,
      scheduledAt: scheduledDate,
      duration,
      status: APPOINTMENT_STATUS.PENDING,
      reason
    });

    await appointment.save();

    res.status(201).json({
      message: 'Appointment booked successfully',
      appointment: formatAppointment(appointment)
    });

  } catch (error) {
    console.error('Create appointment error:', error);
    res.status(500).json({ error: 'Failed to book appointment' });
  }
});

/**
 * GET /api/appointments
 * Get appointments for the current user
 */
app.get('/api/appointments', [
  query('status').optional().isIn(Object.values(APPOINTMENT_STATUS)),
  query('startDate').optional().isISO8601(),
  query('endDate').optional().isISO8601(),
  query('page').optional().isInt({ min: 1 }).toInt(),
  query('limit').optional().isInt({ min: 1, max: 50 }).toInt()
], async (req, res) => {
  try {
    const { status, startDate, endDate, page = 1, limit = 20 } = req.query;
    const userId = req.user.id;
    const userRole = req.user.role;
    const skip = (page - 1) * limit;

    let filter = {};

    // Filter by user role
    if (userRole === 'patient') {
      filter.patientId = userId;
    } else if (userRole === 'doctor') {
      const doctor = await Doctor.findOne({ userId });
      if (doctor) {
        filter.doctorId = doctor._id;
      }
    }

    if (status) {
      filter.status = status;
    }

    if (startDate) {
      filter.scheduledAt = { ...filter.scheduledAt, $gte: new Date(startDate) };
    }

    if (endDate) {
      filter.scheduledAt = { ...filter.scheduledAt, $lte: new Date(endDate) };
    }

    const appointments = await Appointment.find(filter)
      .populate({
        path: 'doctorId',
        populate: { path: 'userId', select: 'firstName lastName email' }
      })
      .populate('patientId', 'firstName lastName email')
      .sort({ scheduledAt: -1 })
      .skip(skip)
      .limit(limit);

    res.json({
      appointments: appointments.map(formatAppointmentWithDetails),
      pagination: { page, limit }
    });

  } catch (error) {
    console.error('Get appointments error:', error);
    res.status(500).json({ error: 'Failed to fetch appointments' });
  }
});

/**
 * GET /api/appointments/:id
 * Get a specific appointment
 */
app.get('/api/appointments/:id', [
  param('id').isMongoId()
], async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.user.id;

    const appointment = await Appointment.findById(id)
      .populate({
        path: 'doctorId',
        populate: { path: 'userId', select: 'firstName lastName email' }
      })
      .populate('patientId', 'firstName lastName email');

    if (!appointment) {
      return res.status(404).json({ error: 'Appointment not found' });
    }

    // Check authorization
    const doctor = await Doctor.findOne({ userId });
    const doctorId = doctor?._id?.toString();

    if (
      appointment.patientId._id.toString() !== userId && 
      appointment.doctorId._id.toString() !== doctorId && 
      req.user.role !== 'admin'
    ) {
      return res.status(403).json({ error: 'Access denied' });
    }

    res.json(formatAppointmentWithDetails(appointment));

  } catch (error) {
    console.error('Get appointment error:', error);
    res.status(500).json({ error: 'Failed to fetch appointment' });
  }
});

/**
 * PATCH /api/appointments/:id/status
 * Update appointment status (confirm, cancel, complete, no-show)
 */
app.patch('/api/appointments/:id/status', [
  param('id').isMongoId(),
  body('status').isIn(Object.values(APPOINTMENT_STATUS)),
  body('notes').optional().trim().escape().isLength({ max: 1000 })
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { id } = req.params;
    const { status, notes } = req.body;
    const userId = req.user.id;

    // Get current appointment
    const appointment = await Appointment.findById(id);
    if (!appointment) {
      return res.status(404).json({ error: 'Appointment not found' });
    }

    // Authorization check
    const doctor = await Doctor.findOne({ userId });
    const doctorId = doctor?._id?.toString();

    const isPatient = appointment.patientId.toString() === userId;
    const isDoctor = appointment.doctorId.toString() === doctorId;

    if (!isPatient && !isDoctor && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Access denied' });
    }

    // Status transition validation
    if (status === APPOINTMENT_STATUS.CANCELLED) {
      const scheduledDate = new Date(appointment.scheduledAt);
      const minutesUntilAppointment = differenceInMinutes(scheduledDate, new Date());

      if (minutesUntilAppointment < CANCELLATION_DEADLINE_MINUTES) {
        return res.status(400).json({ 
          error: 'Cancellation deadline passed',
          message: `Appointments must be cancelled at least ${CANCELLATION_DEADLINE_MINUTES} minutes in advance`
        });
      }
    }

    if (status === APPOINTMENT_STATUS.CONFIRMED && !isDoctor) {
      return res.status(403).json({ error: 'Only doctors can confirm appointments' });
    }

    if ((status === APPOINTMENT_STATUS.COMPLETED || status === APPOINTMENT_STATUS.NO_SHOW) && !isDoctor) {
      return res.status(403).json({ error: 'Only doctors can mark appointments as completed or no-show' });
    }

    // Update status
    appointment.status = status;
    if (notes) {
      appointment.notes = notes;
    }
    appointment.updatedAt = new Date();
    await appointment.save();

    res.json({
      message: `Appointment ${status} successfully`,
      appointment: formatAppointment(appointment)
    });

  } catch (error) {
    console.error('Update appointment status error:', error);
    res.status(500).json({ error: 'Failed to update appointment' });
  }
});

/**
 * DELETE /api/appointments/:id
 * Cancel an appointment
 */
app.delete('/api/appointments/:id', [
  param('id').isMongoId()
], async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.user.id;

    const appointment = await Appointment.findById(id);
    if (!appointment) {
      return res.status(404).json({ error: 'Appointment not found' });
    }

    // Authorization
    if (appointment.patientId.toString() !== userId && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Access denied' });
    }

    // Check cancellation deadline
    const scheduledDate = new Date(appointment.scheduledAt);
    const minutesUntilAppointment = differenceInMinutes(scheduledDate, new Date());

    if (minutesUntilAppointment < CANCELLATION_DEADLINE_MINUTES) {
      return res.status(400).json({ 
        error: 'Cancellation deadline passed',
        message: `Appointments must be cancelled at least ${CANCELLATION_DEADLINE_MINUTES} minutes in advance`
      });
    }

    appointment.status = APPOINTMENT_STATUS.CANCELLED;
    appointment.updatedAt = new Date();
    await appointment.save();

    res.json({
      message: 'Appointment cancelled successfully',
      appointment: formatAppointment(appointment)
    });

  } catch (error) {
    console.error('Cancel appointment error:', error);
    res.status(500).json({ error: 'Failed to cancel appointment' });
  }
});

// ===========================================
// HELPER FUNCTIONS
// ===========================================

function formatAppointment(appointment) {
  return {
    id: appointment._id,
    patientId: appointment.patientId,
    doctorId: appointment.doctorId,
    scheduledAt: appointment.scheduledAt,
    duration: appointment.duration,
    status: appointment.status,
    reason: appointment.reason,
    notes: appointment.notes,
    createdAt: appointment.createdAt,
    updatedAt: appointment.updatedAt
  };
}

function formatAppointmentWithDetails(appointment) {
  const doctor = appointment.doctorId;
  const doctorUser = doctor?.userId;
  const patient = appointment.patientId;

  return {
    id: appointment._id,
    patientId: patient?._id,
    doctorId: doctor?._id,
    scheduledAt: appointment.scheduledAt,
    duration: appointment.duration,
    status: appointment.status,
    reason: appointment.reason,
    notes: appointment.notes,
    createdAt: appointment.createdAt,
    updatedAt: appointment.updatedAt,
    doctor: doctorUser ? {
      firstName: doctorUser.firstName,
      lastName: doctorUser.lastName,
      fullName: `Dr. ${doctorUser.firstName} ${doctorUser.lastName}`,
      email: doctorUser.email,
      specialty: doctor.specialty
    } : null,
    patient: patient ? {
      firstName: patient.firstName,
      lastName: patient.lastName,
      fullName: `${patient.firstName} ${patient.lastName}`,
      email: patient.email
    } : null
  };
}

// ===========================================
// START SERVER
// ===========================================
app.listen(PORT, () => {
  console.log(`📅 Appointment Service running on port ${PORT}`);
});

module.exports = app;
