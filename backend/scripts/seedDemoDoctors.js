require('dotenv').config({ path: require('node:path').resolve(__dirname, '../.env') })

const mongoose = require('mongoose')
const User = require('../models/user')

const demoDoctors = [
  { name: 'Priya Sharma', specialty: 'Cardiology', email: 'demo.priya.sharma@medicare.example' },
  { name: 'Arun Kumar', specialty: 'Dermatology', email: 'demo.arun.kumar@medicare.example' },
  { name: 'Meera Raj', specialty: 'General Medicine', email: 'demo.meera.raj@medicare.example' },
  { name: 'Rahul Menon', specialty: 'Pediatrics', email: 'demo.rahul.menon@medicare.example' },
  { name: 'Karthik Rao', specialty: 'Orthopedics', email: 'demo.karthik.rao@medicare.example' },
  { name: 'Ajay', specialty: 'ENT', email: 'demo.ajay.ent@medicare.example' },
]

async function findExistingDoctor(doctor) {
  const identityMatches = await User.find({
    role: 'doctor',
    specialty: doctor.specialty,
    name: new RegExp(`^${doctor.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i'),
  }).select('_id name email specialty')

  if (identityMatches.length > 1) {
    throw new Error(`More than one existing doctor matches ${doctor.name} (${doctor.specialty}); refusing to choose or modify an account.`)
  }
  return identityMatches[0] || null
}

async function seedDemoDoctors() {
  const password = process.env.DEMO_DOCTOR_PASSWORD
  if (typeof password !== 'string' || password.length < 8 || password.length > 128) {
    throw new Error('Set DEMO_DOCTOR_PASSWORD to an 8–128 character password before running this seed.')
  }
  if (!process.env.MONGODB_URI) {
    throw new Error('MONGODB_URI is not configured in backend/.env.')
  }

  await mongoose.connect(process.env.MONGODB_URI)
  const actions = []

  for (const doctor of demoDoctors) {
    const existingByEmail = await User.findOne({ email: doctor.email })
      .select('_id name email role specialty')
    if (existingByEmail) {
      if (
        existingByEmail.role !== 'doctor' ||
        existingByEmail.name.toLowerCase() !== doctor.name.toLowerCase() ||
        existingByEmail.specialty !== doctor.specialty
      ) {
        throw new Error(`The demo email for ${doctor.name} is already used by a different account; refusing to modify it.`)
      }
      actions.push({ doctor, user: existingByEmail, action: 'exists' })
      continue
    }

    const existingByIdentity = await findExistingDoctor(doctor)
    if (existingByIdentity) {
      actions.push({ doctor, user: existingByIdentity, action: 'reused-existing-doctor' })
      continue
    }

    actions.push({ doctor, user: null, action: 'create' })
  }

  for (const action of actions.filter((item) => item.action === 'create')) {
    const user = new User({
      name: action.doctor.name,
      email: action.doctor.email,
      password,
      role: 'doctor',
      specialty: action.doctor.specialty,
    })
    await user.save()
    action.user = user
    action.action = 'created'
  }

  const verified = await User.find({
    role: 'doctor',
    $or: demoDoctors.map(({ name, specialty }) => ({
      name: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i'),
      specialty,
    })),
  }).select('_id name email specialty')

  for (const doctor of demoDoctors) {
    const matches = verified.filter(
      (user) =>
        user.name.toLowerCase() === doctor.name.toLowerCase() &&
        user.specialty === doctor.specialty,
    )
    if (matches.length !== 1 || !mongoose.isValidObjectId(matches[0]._id)) {
      throw new Error(`Could not verify a unique MongoDB doctor record for ${doctor.name}.`)
    }
  }

  console.log(`Verified ${demoDoctors.length} demo directory entries in ${mongoose.connection.name}.`)
  for (const { doctor, user, action } of actions) {
    console.log(`${action}: ${doctor.name} (${doctor.specialty}) [${user._id}]`)
  }
}

seedDemoDoctors()
  .catch((error) => {
    console.error(`Demo doctor seed failed: ${error.message}`)
    process.exitCode = 1
  })
  .finally(async () => {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect()
    }
  })
