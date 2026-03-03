# MediCare+ - Plateforme de Gestion de RDV Médicaux

Une plateforme microservices complète pour la gestion de rendez-vous médicaux, conçue pour supporter des pics de charge massifs.

## Fonctionnalités

- **Gestion des utilisateurs** - Inscription/connexion patients et médecins
- **Recherche de médecins** - Par spécialité avec pagination
- **Réservation en ligne** - Visualisation des créneaux et réservation en un clic
- **Gestion des conflits** - Verrouillage distribué pour éviter les doubles réservations
- **Notifications asynchrones** - Emails/SMS via architecture événementielle
- **Cache intelligent** - Redis pour les créneaux fréquemment consultés

## Architecture

```
Frontend (React/Tailwind)
         │
    API Gateway (Express)
         │
    ┌────┼────┬────────────┐
    │    │    │            │
  Auth Doctor Appointment  │
    │    │    │            │
PostgreSQL  Redis    RabbitMQ
                           │
                    Notification → MongoDB
```

## Prérequis

- Docker & Docker Compose
- Node.js 20+ (pour le développement local)

## Démarrage Rapide

```bash
# 1. Cloner le projet
cd D:/Desktop/medicare-plus

# 2. Démarrer tous les services
docker-compose up -d

# 3. Vérifier les services
docker-compose ps
```

## Accès aux Services

| Service | URL | Identifiants |
|---------|-----|--------------|
| Frontend | http://localhost:5173 | - |
| API Gateway | http://localhost:3000 | - |
| RabbitMQ Dashboard | http://localhost:15672 | medicare / medicare_secret |

## Structure du Projet

```
medicare-plus/
├── docker-compose.yml       # Orchestration des services
├── init-scripts/            # Scripts d'initialisation PostgreSQL
├── shared/                  # Configuration partagée
│
├── services/
│   ├── api-gateway/         # Point d'entrée unique, JWT validation
│   ├── auth-service/        # Authentification, gestion utilisateurs
│   ├── doctor-service/      # Profils médecins, disponibilités (+ cache)
│   ├── appointment-service/ # Logique RDV, gestion conflits, events
│   └── notification-service/# Consumer RabbitMQ, emails/SMS
│
├── frontend/                # React + Tailwind CSS
│
├── ARCHITECTURE.md          # Documentation technique détaillée
└── README.md
```

## Développement Local

```bash
# Backend (dans chaque dossier service/)
cd services/appointment-service
npm install
npm run dev

# Frontend
cd frontend
npm install
npm run dev
```

## API Endpoints

### Authentification
```bash
# Inscription
POST /api/auth/register
{
  "email": "patient@example.com",
  "password": "password123",
  "firstName": "Jean",
  "lastName": "Dupont",
  "role": "patient"
}

# Connexion
POST /api/auth/login
{
  "email": "patient@example.com",
  "password": "password123"
}
```

### Médecins
```bash
# Liste des médecins
GET /api/doctors?specialty=Cardiologie&page=1&limit=10

# Créneaux disponibles
GET /api/doctors/:id/slots?startDate=2026-03-01&endDate=2026-03-07
```

### Rendez-vous
```bash
# Créer un RDV (nécessite authentification)
POST /api/appointments
Authorization: Bearer <token>
{
  "doctorId": "uuid",
  "scheduledAt": "2026-03-05T10:00:00Z",
  "reason": "Consultation de routine"
}

# Annuler un RDV
DELETE /api/appointments/:id
```

## Tests de Charge

```bash
# Installer k6
# Puis lancer un test de charge sur l'endpoint des créneaux
k6 run --vus 100 --duration 30s scripts/load-test.js
```

## Scalabilité

Pour scaler horizontalement un service :

```bash
# Exemple: 3 instances du service appointment
docker-compose up -d --scale appointment-service=3
```

## Monitoring (optionnel)

Ajouter Prometheus + Grafana pour le monitoring :

```yaml
# docker-compose.override.yml
services:
  prometheus:
    image: prom/prometheus
    ports:
      - "9090:9090"
  
  grafana:
    image: grafana/grafana
    ports:
      - "3001:3000"
```

## Licence

MIT
