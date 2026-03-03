-- ===========================================
-- MediCare+ Database Initialization Script
-- ===========================================

-- Users table (for Auth Service)
CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email VARCHAR(255) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    role VARCHAR(20) NOT NULL CHECK (role IN ('patient', 'doctor', 'admin')),
    first_name VARCHAR(100) NOT NULL,
    last_name VARCHAR(100) NOT NULL,
    phone VARCHAR(20),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Doctors table (for Doctor Service)
CREATE TABLE IF NOT EXISTS doctors (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    specialty VARCHAR(100) NOT NULL,
    license_number VARCHAR(50) UNIQUE NOT NULL,
    bio TEXT,
    consultation_duration INTEGER DEFAULT 30, -- in minutes
    consultation_fee DECIMAL(10, 2),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Doctor Availabilities table
CREATE TABLE IF NOT EXISTS doctor_availabilities (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    doctor_id UUID REFERENCES doctors(id) ON DELETE CASCADE,
    day_of_week INTEGER NOT NULL CHECK (day_of_week BETWEEN 0 AND 6), -- 0 = Sunday
    start_time TIME NOT NULL,
    end_time TIME NOT NULL,
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(doctor_id, day_of_week, start_time)
);

-- Appointments table (for Appointment Service)
CREATE TABLE IF NOT EXISTS appointments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    patient_id UUID REFERENCES users(id) ON DELETE CASCADE,
    doctor_id UUID REFERENCES doctors(id) ON DELETE CASCADE,
    scheduled_at TIMESTAMP WITH TIME ZONE NOT NULL,
    duration INTEGER NOT NULL DEFAULT 30, -- in minutes
    status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'cancelled', 'completed', 'no_show')),
    reason TEXT,
    notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT no_overlap EXCLUDE USING gist (
        doctor_id WITH =,
        tstzrange(scheduled_at, scheduled_at + (duration || ' minutes')::interval) WITH &&
    ) WHERE (status NOT IN ('cancelled'))
);

-- Indexes for performance
CREATE INDEX idx_appointments_doctor_scheduled ON appointments(doctor_id, scheduled_at);
CREATE INDEX idx_appointments_patient ON appointments(patient_id);
CREATE INDEX idx_appointments_status ON appointments(status);
CREATE INDEX idx_doctor_availabilities_doctor ON doctor_availabilities(doctor_id);
CREATE INDEX idx_users_email ON users(email);
CREATE INDEX idx_users_role ON users(role);

-- Install btree_gist extension for exclusion constraint
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- Sample data for development
INSERT INTO users (id, email, password_hash, role, first_name, last_name, phone) VALUES
    ('a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11', 'dr.dupont@medicare.com', '$2b$10$example_hash_1', 'doctor', 'Jean', 'Dupont', '+33612345678'),
    ('a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a12', 'dr.martin@medicare.com', '$2b$10$example_hash_2', 'doctor', 'Marie', 'Martin', '+33612345679'),
    ('a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a13', 'patient1@example.com', '$2b$10$example_hash_3', 'patient', 'Pierre', 'Bernard', '+33612345680')
ON CONFLICT (email) DO NOTHING;

INSERT INTO doctors (id, user_id, specialty, license_number, bio, consultation_duration, consultation_fee) VALUES
    ('b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11', 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11', 'Médecine Générale', 'MED-2020-001', 'Médecin généraliste avec 15 ans d''expérience', 30, 25.00),
    ('b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a12', 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a12', 'Cardiologie', 'MED-2020-002', 'Cardiologue spécialisée en insuffisance cardiaque', 45, 50.00)
ON CONFLICT (license_number) DO NOTHING;

INSERT INTO doctor_availabilities (doctor_id, day_of_week, start_time, end_time) VALUES
    ('b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11', 1, '09:00', '12:00'),
    ('b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11', 1, '14:00', '18:00'),
    ('b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11', 2, '09:00', '12:00'),
    ('b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11', 3, '09:00', '18:00'),
    ('b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a12', 1, '08:00', '12:00'),
    ('b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a12', 3, '14:00', '19:00'),
    ('b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a12', 5, '09:00', '17:00')
ON CONFLICT DO NOTHING;
