module.exports = {
  // JWT Configuration
  jwt: {
    secret: process.env.JWT_SECRET || 'medicare_jwt_super_secret_key_2026',
    expiresIn: process.env.JWT_EXPIRES_IN || '7d',
    algorithm: 'HS256'
  },

  // Redis Configuration
  redis: {
    url: process.env.REDIS_URL || 'redis://localhost:6379',
    options: {
      retryDelayOnFailover: 100,
      maxRetriesPerRequest: 3
    }
  },

  // RabbitMQ Configuration
  rabbitmq: {
    url: process.env.RABBITMQ_URL || 'amqp://medicare:medicare_secret@localhost:5672',
    exchanges: {
      notifications: 'medicare.notifications',
      appointments: 'medicare.appointments'
    },
    queues: {
      emailNotifications: 'email.notifications',
      smsNotifications: 'sms.notifications',
      appointmentEvents: 'appointment.events'
    }
  },

  // Service URLs
  services: {
    auth: process.env.AUTH_SERVICE_URL || 'http://localhost:3001',
    doctor: process.env.DOCTOR_SERVICE_URL || 'http://localhost:3002',
    appointment: process.env.APPOINTMENT_SERVICE_URL || 'http://localhost:3003',
    notification: process.env.NOTIFICATION_SERVICE_URL || 'http://localhost:3004'
  },

  // Cache TTL (in seconds)
  cache: {
    doctorAvailability: parseInt(process.env.CACHE_TTL) || 300, // 5 minutes
    doctorProfile: 600, // 10 minutes
    userSession: 3600 // 1 hour
  },

  // Appointment settings
  appointment: {
    minBookingAdvance: 60, // minutes before appointment
    maxBookingAdvance: 90, // days in advance
    defaultDuration: 30, // minutes
    cancellationDeadline: 120 // minutes before appointment
  }
};
