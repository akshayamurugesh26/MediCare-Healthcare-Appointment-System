const mongoose = require('mongoose')

const appointmentSchema = new mongoose.Schema(
  {
    patient: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    doctorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      index: true,
    },
    doctor: {
      type: String,
      required: true,
      trim: true,
    },
    specialty: {
      type: String,
      required: true,
      trim: true,
    },
    date: {
      type: String,
      required: true,
      match: /^\d{4}-\d{2}-\d{2}$/,
    },
    time: {
      type: String,
      required: true,
      match: /^([01]\d|2[0-3]):[0-5]\d$/,
    },
    durationMinutes: {
      type: Number,
      enum: [15, 30, 60],
      default: 30,
      required: true,
    },
    slotKey: {
      type: String,
    },
    status: {
      type: String,
      enum: ['pending', 'upcoming', 'confirmed', 'rejected', 'completed', 'cancelled'],
      default: 'upcoming',
      required: true,
    },
  },
  { timestamps: true },
)

appointmentSchema.index({ slotKey: 1 }, { unique: true, sparse: true })

module.exports = mongoose.model('Appointment', appointmentSchema)
