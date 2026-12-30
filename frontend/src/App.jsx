
import { useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import './App.css';
import Auth from './Auth';
import PatientDashboard from './PatientDashboard';
import DoctorDashboard from './DoctorDashboard';
import ThemeToggle from './ThemeToggle';
const specialties = [
  { name: 'Cardiology', icon: '❤️' },
  { name: 'Dermatology', icon: '🧴' },
  { name: 'General Medicine', icon: '🩺' },
  { name: 'Pediatrics', icon: '👶' },
  { name: 'Neurology', icon: '🧠' },
  { name: 'Orthopedics', icon: '🦴' },
  { name: 'Gynecology', icon: '🌸' },
  { name: 'Obstetrics', icon: '🤰' },
  { name: 'Ophthalmology', icon: '👁️' },
  { name: 'Dentistry', icon: '🦷' },
  { name: 'Psychiatry', icon: '🧘' },
  { name: 'ENT', icon: '👂' },
  { name: 'Oncology', icon: '🎗️' },
  { name: 'Urology', icon: '🩺' },
  { name: 'Nephrology', icon: '🫘' },
  { name: 'Gastroenterology', icon: '🫃' },
  { name: 'Pulmonology', icon: '🫁' },
  { name: 'Endocrinology', icon: '🧬' },
  { name: 'Rheumatology', icon: '🦴' },
  { name: 'Hematology', icon: '🩸' },
  { name: 'Physiotherapy', icon: '🏃' },
  { name: 'Nutrition & Dietetics', icon: '🥗' },
  { name: 'Radiology', icon: '🩻' },
  { name: 'Anesthesiology', icon: '💉' },
  { name: 'Infectious Diseases', icon: '🦠' },
  { name: 'Emergency Medicine', icon: '🚑' },
];

function App() {
  const [showAuth, setShowAuth] = useState(false);
  const [sessionToken, setSessionToken] = useState(() =>
    localStorage.getItem('medicare-token'),
  );
  const [loggedInUser, setLoggedInUser] = useState(() => {
  try {
    return JSON.parse(localStorage.getItem('medicare-user')) || null;
  } catch {
    return null;
  }
});
  const [authMode, setAuthMode] = useState('register');
  const [search, setSearch] = useState('');
  const [selectedSpecialty, setSelectedSpecialty] = useState('All');
  const [doctors, setDoctors] = useState([]);
  const [doctorsLoading, setDoctorsLoading] = useState(true);
  const [doctorsError, setDoctorsError] = useState('');

  useEffect(() => {
    let active = true;
    axios.get('/api/doctors')
      .then((response) => {
        if (active) setDoctors(response.data.doctors);
      })
      .catch((error) => {
        if (active) {
          setDoctorsError(
            error.response?.data?.message ||
            'Could not load registered doctors. Please try again later.',
          );
        }
      })
      .finally(() => {
        if (active) setDoctorsLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const doctorSpecialties = useMemo(
    () => Array.from(new Set(doctors.map((doctor) => doctor.specialty?.trim()).filter(Boolean)))
      .sort((left, right) => left.localeCompare(right)),
    [doctors],
  );
  const displayedSpecialties = useMemo(
    () => Array.from(new Set([
      ...specialties.map((specialty) => specialty.name),
      ...doctorSpecialties,
    ])),
    [doctorSpecialties],
  );

  const visibleDoctors = useMemo(() => {
    return doctors.filter((doctor) => {
      const matchesSpecialty =
        selectedSpecialty === 'All' ||
        doctor.specialty === selectedSpecialty;

      const searchText = search.toLowerCase();
      const matchesSearch =
        doctor.name.toLowerCase().includes(searchText) ||
        (doctor.specialty || '').toLowerCase().includes(searchText);

      return matchesSpecialty && matchesSearch;
    });
  }, [doctors, search, selectedSpecialty]);

  const openAuth = (mode) => {
    setAuthMode(mode);
    setShowAuth(true);
  };

  const handleLogout = () => {
    localStorage.removeItem('medicare-user');
    localStorage.removeItem('medicare-token');
    setLoggedInUser(null);
    setSessionToken(null);
  };

 if (showAuth) {
  return (
    <Auth
      key={authMode}
      initialMode={authMode}
      onClose={() => setShowAuth(false)}
      onLogin={(user, token) => {
        setLoggedInUser(user);
        setSessionToken(token);
        setShowAuth(false);
      }}
    />
  );
}
if (loggedInUser && sessionToken && loggedInUser.role === "patient") {
  return (
    <PatientDashboard
      user={loggedInUser}
      token={sessionToken}
      onLogout={handleLogout}
    />
  );
}
if (loggedInUser && sessionToken && loggedInUser.role === "doctor") {
  return (
    <DoctorDashboard
      user={loggedInUser}
      token={sessionToken}
      onLogout={handleLogout}
    />
  );
}
  return (
    <div className="app">
      <header className="site-header">
        <a className="logo" href="#home">
          <span className="logo-icon">✚</span>
          <span>MediCare</span>
        </a>

        <nav className="main-nav">
          <a href="#home">Home</a>
          <a href="#specialties">Specialties</a>
          <a href="#doctors">Doctors</a>
          <a href="#about">About</a>
        </nav>

        <div className="header-actions">
          <ThemeToggle />

          <button
            className="login-btn"
            onClick={() => openAuth('login')}
          >
            Login
          </button>

          <button
            className="register-btn"
            onClick={() => openAuth('register')}
          >
            Register
          </button>
        </div>
      </header>

      <main>
        <section className="hero" id="home">
          <div className="hero-content">
            <span className="eyebrow">YOUR HEALTH, OUR PRIORITY</span>
            <h1>
              Find the right care for <span>every need.</span>
            </h1>
            <p>
              Explore registered doctors across a growing range of medical
              specialties and find care that fits your needs.
            </p>

            <div className="hero-actions">
              <a className="primary-btn" href="#doctors">
                Find a Doctor <span aria-hidden="true">→</span>
              </a>
              <a className="secondary-btn" href="#specialties">
                Explore specialties
              </a>
            </div>

            <div className="hero-stats">
              <div>
                <strong>{doctorSpecialties.length}</strong>
                <span>Specialties</span>
              </div>
              <div>
                <strong>{doctorsLoading ? '…' : `${doctors.length}`}</strong>
                <span>Registered doctors</span>
              </div>
              <div>
                <strong>24/7</strong>
                <span>Online access</span>
              </div>
            </div>
          </div>

          <div className="hero-card">
            <div className="hero-card-icon">✚</div>
            <span>CARE THAT'S ALWAYS HERE</span>
            <h2>Your health journey starts here.</h2>
            <p>Connect with healthcare professionals.</p>
          </div>
        </section>

        <section className="specialties-section" id="specialties">
          <div className="section-heading">
            <span className="eyebrow">OUR SPECIALTIES</span>
            <h2>Healthcare for every need</h2>
            <p>Explore our range of medical departments.</p>
          </div>

          <div className="specialties-grid">
            {displayedSpecialties.map((specialtyName) => {
              const specialty = specialties.find((item) => item.name === specialtyName);
              return (
                <button
                  className={`specialty-card ${
                    selectedSpecialty === specialtyName ? 'active' : ''
                  }`}
                  key={specialtyName}
                  onClick={() => {
                    setSelectedSpecialty(specialtyName);
                    document.getElementById('doctors')?.scrollIntoView({
                      behavior: 'smooth',
                    });
                  }}
                >
                  <span className="specialty-icon">{specialty?.icon || '✚'}</span>
                  <span>{specialtyName}</span>
                </button>
              );
            })}
          </div>
        </section>

        <section className="doctors-section" id="doctors">
          <div className="section-heading">
            <span className="eyebrow">MEET OUR DOCTORS</span>
            <h2>Find your healthcare specialist</h2>
            <p>Search and explore doctors by name or specialty.</p>
          </div>

          <div className="doctor-filters">
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search doctor or specialty..."
              aria-label="Search doctors"
            />

            <select
              value={selectedSpecialty}
              onChange={(event) => setSelectedSpecialty(event.target.value)}
              aria-label="Filter by specialty"
            >
              <option value="All">All Specialties</option>
              {doctorSpecialties.map((specialty) => (
                <option key={specialty} value={specialty}>
                  {specialty}
                </option>
              ))}
            </select>

            <button
              className="clear-filter-btn"
              onClick={() => {
                setSearch('');
                setSelectedSpecialty('All');
              }}
            >
              Clear Filters
            </button>
          </div>

          <div className="doctors-grid">
            {doctorsLoading ? (
              <p className="no-doctors" role="status">Loading registered doctors…</p>
            ) : doctorsError ? (
              <p className="no-doctors" role="alert">{doctorsError}</p>
            ) : visibleDoctors.length > 0 ? (
              visibleDoctors.map((doctor) => (
                <article className="doctor-card" key={doctor.id}>
                  <div className="doctor-avatar" aria-hidden="true">🩺</div>
                  <span className="doctor-specialty">{doctor.specialty || 'Specialty not listed'}</span>
                  <h3>{doctor.name}</h3>
                  <p>Registered MediCare healthcare professional.</p>
                  <button
                    className="book-btn"
                    onClick={() => openAuth('login')}
                  >
                    Book Appointment
                  </button>
                </article>
              ))
            ) : (
              <p className="no-doctors">
                {doctors.length === 0
                  ? 'No registered doctors are currently available.'
                  : 'No registered doctors match this search or specialty.'}
              </p>
            )}
          </div>
        </section>

        <section className="about-section" id="about">
          <div className="section-heading">
            <span className="eyebrow">ABOUT MEDICARE</span>
            <h2>Healthcare made simpler</h2>
            <p>
              MediCare is a healthcare appointment booking project
              designed to help users explore medical specialties,
              discover doctors and access appointment services.
            </p>
          </div>
        </section>
      </main>

      <footer className="site-footer">
        <a className="logo" href="#home">
          <span className="logo-icon">✚</span>
          <span>MediCare</span>
        </a>
        <p>© {new Date().getFullYear()} MediCare. Academic project.</p>
      </footer>
    </div>
  );
}

export default App;
