# MediCare+ - Architecture Microservices

## Vue d'ensemble

MediCare+ est une plateforme de gestion de rendez-vous médicaux conçue pour supporter des pics de charge massifs grâce à une architecture microservices pilotée par les événements.

## Schéma d'Architecture

```
┌─────────────────────────────────────────────────────────────────────────────────┐
│                                    FRONTEND                                      │
│                          React + Tailwind CSS (Vite)                            │
│                              Port: 5173                                          │
└─────────────────────────────────────────┬───────────────────────────────────────┘
                                          │
                                          ▼
┌─────────────────────────────────────────────────────────────────────────────────┐
│                               API GATEWAY                                        │
│                            Express.js + JWT Auth                                 │
│                     Rate Limiting, Load Balancing, Routing                       │
│                                Port: 3000                                        │
└────────┬───────────────────────┬────────────────────────┬───────────────────────┘
         │                       │                        │
         ▼                       ▼                        ▼
┌─────────────────┐   ┌─────────────────┐   ┌─────────────────┐
│  AUTH SERVICE   │   │ DOCTOR SERVICE  │   │ APPOINTMENT SVC │
│                 │   │                 │   │                 │
│ • User Register │   │ • Doctor CRUD   │   │ • Book/Cancel   │
│ • Login/Logout  │   │ • Specialties   │   │ • Conflict Mgmt │
│ • JWT Tokens    │   │ • Availabilities│   │ • Status Update │
│ • Session Mgmt  │   │ • Slots (cached)│   │ • Event Publish │
│                 │   │                 │   │                 │
│   Port: 3001    │   │   Port: 3002    │   │   Port: 3003    │
└────────┬────────┘   └────────┬────────┘   └────────┬────────┘
         │                     │                     │
         ▼                     ▼                     │
┌─────────────────────────────────────────┐         │
│              POSTGRESQL                  │         │
│                                         │         │
│  • users, doctors, appointments         │         │
│  • doctor_availabilities                │         │
│  • Exclusion constraints                │         │
│                                         │         │
│              Port: 5432                 │         │
└─────────────────────────────────────────┘         │
                                                    │
         ┌──────────────────────────────────────────┤
         │                                          │
         ▼                                          ▼
┌─────────────────┐                      ┌─────────────────┐
│     REDIS       │                      │   RABBITMQ      │
│                 │                      │                 │
│ • Doctor slots  │                      │ Exchange:       │
│   cache (5min)  │                      │ medicare.       │
│ • Session cache │                      │ notifications   │
│ • Rate limiting │                      │                 │
│ • Distributed   │                      │ Routing Keys:   │
│   locks         │                      │ appointment.*   │
│                 │                      │                 │
│   Port: 6379    │                      │ Port: 5672      │
└─────────────────┘                      └────────┬────────┘
                                                  │
                                                  ▼
                                        ┌─────────────────┐
                                        │ NOTIFICATION   │
                                        │    SERVICE     │
                                        │                │
                                        │ • Email (SMTP) │
                                        │ • SMS (API)    │
                                        │ • Templates    │
                                        │ • Logs MongoDB │
                                        │                │
                                        │  Port: 3004    │
                                        └────────┬───────┘
                                                 │
                                                 ▼
                                        ┌─────────────────┐
                                        │    MONGODB      │
                                        │                 │
                                        │ Notification    │
                                        │ history & logs  │
                                        │                 │
                                        │   Port: 27017   │
                                        └─────────────────┘
```

## Flux de Communication

### 1. Création de Rendez-vous (Synchrone + Asynchrone)

```
    Patient                API Gateway         Appointment Service      RabbitMQ         Notification Service
       │                        │                       │                  │                       │
       │  POST /appointments    │                       │                  │                       │
       │───────────────────────►│                       │                  │                       │
       │                        │  JWT Validation       │                  │                       │
       │                        │  + Forward Request    │                  │                       │
       │                        │──────────────────────►│                  │                       │
       │                        │                       │                  │                       │
       │                        │                       │  1. Acquire Lock │                       │
       │                        │                       │     (Redis)      │                       │
       │                        │                       │                  │                       │
       │                        │                       │  2. Check Conflicts                      │
       │                        │                       │     (PostgreSQL) │                       │
       │                        │                       │                  │                       │
       │                        │                       │  3. Create RDV   │                       │
       │                        │                       │                  │                       │
       │                        │                       │  4. Publish Event│                       │
       │                        │                       │─────────────────►│                       │
       │                        │                       │                  │   appointment.created │
       │                        │  { appointment }      │                  │──────────────────────►│
       │  201 Created           │◄──────────────────────│                  │                       │
       │◄───────────────────────│                       │   5. Release Lock│                       │
       │                        │                       │      (Redis)     │                       │
       │                        │                       │                  │   6. Send Email/SMS   │
       │                        │                       │                  │       (Async)         │
```

### 2. Consultation des Créneaux (avec Cache)

```
    Patient           API Gateway        Doctor Service           Redis
       │                   │                    │                   │
       │  GET /doctors/:id/slots               │                   │
       │──────────────────►│                    │                   │
       │                   │  Forward           │                   │
       │                   │───────────────────►│                   │
       │                   │                    │   Check Cache     │
       │                   │                    │──────────────────►│
       │                   │                    │                   │
       │                   │                    │   Cache HIT?      │
       │                   │                    │◄──────────────────│
       │                   │                    │                   │
       │                   │          [If MISS: Query PostgreSQL]   │
       │                   │          [Store in Cache - TTL 2min]   │
       │                   │                    │                   │
       │  { slots }        │  { slots }         │                   │
       │◄──────────────────│◄───────────────────│                   │
```

## Stratégies de Scalabilité

### 1. Cache Redis
- **Créneaux disponibles**: TTL de 2 minutes pour équilibrer fraîcheur et performance
- **Profils médecins**: TTL de 10 minutes
- **Verrouillage distribué**: Empêche les double-réservations lors de pics

### 2. Event-Driven Architecture
- Découplage complet entre création de RDV et notifications
- Le service de notification peut être scalé indépendamment
- Files d'attente durables pour garantir la livraison

### 3. Rate Limiting
- Global: 1000 requêtes / 15 min par IP
- Auth endpoints: 20 requêtes / 15 min (protection brute-force)

### 4. Base de données
- Contraintes d'exclusion PostgreSQL pour éviter les conflits
- Index optimisés sur les colonnes fréquemment requêtées
- Verrouillage au niveau ligne lors des transactions

## Gestion des Conflits de Créneaux

```javascript
// Stratégie multi-niveaux:

// 1. Verrouillage Redis distribué
const lock = await redis.set(`lock:${doctorId}:${slot}`, '1', 'EX', 10, 'NX');

// 2. Transaction PostgreSQL avec SELECT FOR UPDATE
await client.query('BEGIN');
const conflicts = await client.query(`
  SELECT id FROM appointments 
  WHERE doctor_id = $1 AND ...
  FOR UPDATE
`);

// 3. Contrainte d'exclusion PostgreSQL (failsafe)
CONSTRAINT no_overlap EXCLUDE USING gist (
  doctor_id WITH =,
  tstzrange(scheduled_at, scheduled_at + duration) WITH &&
)
```

## Variables d'Environnement

| Variable | Service | Description |
|----------|---------|-------------|
| `JWT_SECRET` | Auth, Gateway | Clé secrète JWT |
| `DATABASE_URL` | Auth, Doctor, Appointment | URL PostgreSQL |
| `REDIS_URL` | Tous | URL Redis |
| `RABBITMQ_URL` | Appointment, Notification | URL RabbitMQ |
| `CACHE_TTL` | Doctor | Durée cache (secondes) |

## Démarrage Rapide

```bash
# Cloner et démarrer
cd D:/Desktop/medicare-plus
docker-compose up -d

# URLs
Frontend:    http://localhost:5173
API Gateway: http://localhost:3000
RabbitMQ UI: http://localhost:15672 (medicare/medicare_secret)
PostgreSQL:  localhost:5432
```

## Endpoints Principaux

### Auth Service
- `POST /api/auth/register` - Inscription
- `POST /api/auth/login` - Connexion
- `POST /api/auth/logout` - Déconnexion
- `GET /api/auth/me` - Profil utilisateur

### Doctor Service
- `GET /api/doctors` - Liste des médecins
- `GET /api/doctors/:id` - Détails médecin
- `GET /api/doctors/:id/slots` - Créneaux disponibles
- `POST /api/doctors/:id/availabilities` - Définir disponibilités

### Appointment Service
- `POST /api/appointments` - Créer RDV
- `GET /api/appointments` - Mes RDV
- `PATCH /api/appointments/:id/status` - Modifier statut
- `DELETE /api/appointments/:id` - Annuler RDV

## Technologies

| Composant | Technologie |
|-----------|-------------|
| Frontend | React 18, Tailwind CSS 3, Vite 5 |
| Backend | Node.js 20, Express 4 |
| BDD Relationnelle | PostgreSQL 15 |
| BDD Documents | MongoDB 7 |
| Cache | Redis 7 |
| Message Broker | RabbitMQ 3 |
| Conteneurisation | Docker, Docker Compose |
