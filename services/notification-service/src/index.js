const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const mongoose = require('mongoose');
const amqp = require('amqplib');
const nodemailer = require('nodemailer');
const Handlebars = require('handlebars');

const app = express();
const PORT = process.env.PORT || 3004;

// ===========================================
// DATABASE CONNECTION (MongoDB for notification logs)
// ===========================================
mongoose.connect(process.env.MONGODB_URL || 'mongodb://localhost:27017/notifications')
  .then(() => console.log('✅ Connected to MongoDB'))
  .catch(err => console.error('MongoDB connection error:', err));

// Notification Log Schema
const notificationSchema = new mongoose.Schema({
  type: { type: String, enum: ['email', 'sms'], required: true },
  recipient: { type: String, required: true },
  subject: String,
  content: String,
  eventType: String,
  eventData: mongoose.Schema.Types.Mixed,
  status: { type: String, enum: ['pending', 'sent', 'failed'], default: 'pending' },
  error: String,
  sentAt: Date,
  createdAt: { type: Date, default: Date.now }
});

const Notification = mongoose.model('Notification', notificationSchema);

// ===========================================
// EMAIL TRANSPORTER SETUP
// ===========================================
const emailTransporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST || 'smtp.ethereal.email',
  port: parseInt(process.env.SMTP_PORT) || 587,
  secure: false,
  auth: {
    user: process.env.SMTP_USER || 'test@ethereal.email',
    pass: process.env.SMTP_PASS || 'testpassword'
  }
});

// ===========================================
// EMAIL TEMPLATES
// ===========================================
const emailTemplates = {
  'appointment.created': {
    subject: 'Confirmation de votre rendez-vous - MediCare+',
    body: `
      <h2>Votre rendez-vous est confirmé!</h2>
      <p>Bonjour,</p>
      <p>Votre rendez-vous a été réservé avec succès.</p>
      <div style="background: #f5f5f5; padding: 15px; border-radius: 5px; margin: 20px 0;">
        <p><strong>Date:</strong> {{formattedDate}}</p>
        <p><strong>Heure:</strong> {{formattedTime}}</p>
        <p><strong>Durée:</strong> {{duration}} minutes</p>
        {{#if reason}}
        <p><strong>Motif:</strong> {{reason}}</p>
        {{/if}}
      </div>
      <p>Veuillez arriver 10 minutes avant l'heure de votre rendez-vous.</p>
      <p>Pour annuler ou modifier votre rendez-vous, connectez-vous à votre espace patient.</p>
      <br>
      <p>Cordialement,<br>L'équipe MediCare+</p>
    `
  },
  'appointment.confirmed': {
    subject: 'Rendez-vous confirmé par le médecin - MediCare+',
    body: `
      <h2>Votre rendez-vous a été confirmé</h2>
      <p>Bonjour,</p>
      <p>Le médecin a confirmé votre rendez-vous.</p>
      <div style="background: #e8f5e9; padding: 15px; border-radius: 5px; margin: 20px 0;">
        <p><strong>Date:</strong> {{formattedDate}}</p>
        <p><strong>Heure:</strong> {{formattedTime}}</p>
      </div>
      <p>À bientôt!</p>
      <br>
      <p>Cordialement,<br>L'équipe MediCare+</p>
    `
  },
  'appointment.cancelled': {
    subject: 'Rendez-vous annulé - MediCare+',
    body: `
      <h2>Votre rendez-vous a été annulé</h2>
      <p>Bonjour,</p>
      <p>Votre rendez-vous prévu le {{formattedDate}} à {{formattedTime}} a été annulé.</p>
      <p>Si vous souhaitez prendre un nouveau rendez-vous, connectez-vous à votre espace patient.</p>
      <br>
      <p>Cordialement,<br>L'équipe MediCare+</p>
    `
  },
  'appointment.reminder': {
    subject: 'Rappel: Rendez-vous demain - MediCare+',
    body: `
      <h2>Rappel de votre rendez-vous</h2>
      <p>Bonjour,</p>
      <p>Nous vous rappelons que vous avez un rendez-vous demain:</p>
      <div style="background: #fff3e0; padding: 15px; border-radius: 5px; margin: 20px 0;">
        <p><strong>Date:</strong> {{formattedDate}}</p>
        <p><strong>Heure:</strong> {{formattedTime}}</p>
      </div>
      <p>N'oubliez pas d'apporter votre carte vitale et vos documents médicaux.</p>
      <br>
      <p>Cordialement,<br>L'équipe MediCare+</p>
    `
  }
};

// ===========================================
// RABBITMQ CONSUMER
// ===========================================
const EXCHANGE_NAME = 'medicare.notifications';
const QUEUE_NAME = 'notification.processor';

async function startRabbitMQConsumer() {
  try {
    const connection = await amqp.connect(process.env.RABBITMQ_URL || 'amqp://localhost');
    const channel = await connection.createChannel();

    // Declare exchange and queue
    await channel.assertExchange(EXCHANGE_NAME, 'topic', { durable: true });
    await channel.assertQueue(QUEUE_NAME, { durable: true });
    
    // Bind to all appointment events
    await channel.bindQueue(QUEUE_NAME, EXCHANGE_NAME, 'appointment.*');

    // Set prefetch to process one message at a time
    channel.prefetch(1);

    console.log('📥 Waiting for notification events...');

    channel.consume(QUEUE_NAME, async (msg) => {
      if (msg) {
        try {
          const event = JSON.parse(msg.content.toString());
          console.log(`📨 Received event: ${event.eventType}`);
          
          await processNotificationEvent(event);
          
          channel.ack(msg);
        } catch (error) {
          console.error('Error processing message:', error);
          // Reject and requeue on failure
          channel.nack(msg, false, true);
        }
      }
    });

    // Handle connection close
    connection.on('close', () => {
      console.error('RabbitMQ connection closed, reconnecting...');
      setTimeout(startRabbitMQConsumer, 5000);
    });

  } catch (error) {
    console.error('RabbitMQ consumer error:', error);
    setTimeout(startRabbitMQConsumer, 5000);
  }
}

// ===========================================
// EVENT PROCESSING
// ===========================================
async function processNotificationEvent(event) {
  const { eventType, data } = event;

  // Skip if no template for this event type
  if (!emailTemplates[eventType]) {
    console.log(`No template for event type: ${eventType}`);
    return;
  }

  // Prepare template data
  const scheduledDate = new Date(data.scheduledAt);
  const templateData = {
    ...data,
    formattedDate: scheduledDate.toLocaleDateString('fr-FR', {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    }),
    formattedTime: scheduledDate.toLocaleTimeString('fr-FR', {
      hour: '2-digit',
      minute: '2-digit'
    })
  };

  // TODO: In production, fetch patient email from Auth Service
  // For now, we'll use a placeholder
  const recipientEmail = data.patientEmail || 'patient@example.com';

  // Send email notification
  await sendEmailNotification(eventType, recipientEmail, templateData, data);
}

async function sendEmailNotification(eventType, recipient, templateData, eventData) {
  const template = emailTemplates[eventType];
  
  // Compile template
  const subjectTemplate = Handlebars.compile(template.subject);
  const bodyTemplate = Handlebars.compile(template.body);

  const subject = subjectTemplate(templateData);
  const htmlContent = bodyTemplate(templateData);

  // Create notification log
  const notification = new Notification({
    type: 'email',
    recipient,
    subject,
    content: htmlContent,
    eventType,
    eventData,
    status: 'pending'
  });

  try {
    // Send email
    const info = await emailTransporter.sendMail({
      from: '"MediCare+" <noreply@medicare-plus.com>',
      to: recipient,
      subject,
      html: htmlContent
    });

    // Update notification status
    notification.status = 'sent';
    notification.sentAt = new Date();
    await notification.save();

    console.log(`✉️ Email sent: ${info.messageId}`);
  } catch (error) {
    notification.status = 'failed';
    notification.error = error.message;
    await notification.save();

    console.error('Email sending failed:', error);
    throw error; // Re-throw to trigger message requeue
  }
}

// SMS sending function (placeholder - integrate with actual SMS provider)
async function sendSMSNotification(phoneNumber, message, eventData) {
  const notification = new Notification({
    type: 'sms',
    recipient: phoneNumber,
    content: message,
    eventType: eventData.eventType,
    eventData,
    status: 'pending'
  });

  try {
    // TODO: Integrate with SMS provider (Twilio, Vonage, etc.)
    // const response = await smsProvider.send({ to: phoneNumber, body: message });
    
    console.log(`📱 SMS would be sent to ${phoneNumber}: ${message}`);
    
    notification.status = 'sent';
    notification.sentAt = new Date();
    await notification.save();
  } catch (error) {
    notification.status = 'failed';
    notification.error = error.message;
    await notification.save();
    throw error;
  }
}

// ===========================================
// EXPRESS ROUTES (for admin/monitoring)
// ===========================================
app.use(helmet());
app.use(cors());
app.use(express.json());

app.get('/health', (req, res) => {
  res.json({ 
    status: 'ok', 
    service: 'notification-service', 
    timestamp: new Date().toISOString() 
  });
});

// Get notification history
app.get('/api/notifications', async (req, res) => {
  try {
    const { type, status, limit = 50, page = 1 } = req.query;
    const skip = (page - 1) * limit;

    const filter = {};
    if (type) filter.type = type;
    if (status) filter.status = status;

    const notifications = await Notification.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(parseInt(limit));

    const total = await Notification.countDocuments(filter);

    res.json({
      notifications,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total,
        totalPages: Math.ceil(total / limit)
      }
    });
  } catch (error) {
    console.error('Get notifications error:', error);
    res.status(500).json({ error: 'Failed to fetch notifications' });
  }
});

// Get notification stats
app.get('/api/notifications/stats', async (req, res) => {
  try {
    const stats = await Notification.aggregate([
      {
        $group: {
          _id: { type: '$type', status: '$status' },
          count: { $sum: 1 }
        }
      }
    ]);

    const result = {
      email: { pending: 0, sent: 0, failed: 0 },
      sms: { pending: 0, sent: 0, failed: 0 }
    };

    stats.forEach(s => {
      if (result[s._id.type]) {
        result[s._id.type][s._id.status] = s.count;
      }
    });

    res.json(result);
  } catch (error) {
    console.error('Get stats error:', error);
    res.status(500).json({ error: 'Failed to fetch stats' });
  }
});

// Retry failed notification
app.post('/api/notifications/:id/retry', async (req, res) => {
  try {
    const notification = await Notification.findById(req.params.id);
    
    if (!notification) {
      return res.status(404).json({ error: 'Notification not found' });
    }

    if (notification.status !== 'failed') {
      return res.status(400).json({ error: 'Can only retry failed notifications' });
    }

    // Resend based on type
    if (notification.type === 'email') {
      await emailTransporter.sendMail({
        from: '"MediCare+" <noreply@medicare-plus.com>',
        to: notification.recipient,
        subject: notification.subject,
        html: notification.content
      });
    }

    notification.status = 'sent';
    notification.sentAt = new Date();
    notification.error = null;
    await notification.save();

    res.json({ message: 'Notification resent successfully', notification });
  } catch (error) {
    console.error('Retry notification error:', error);
    res.status(500).json({ error: 'Failed to retry notification' });
  }
});

// ===========================================
// START SERVER & CONSUMER
// ===========================================
app.listen(PORT, () => {
  console.log(`🔔 Notification Service running on port ${PORT}`);
  startRabbitMQConsumer();
});

module.exports = app;
