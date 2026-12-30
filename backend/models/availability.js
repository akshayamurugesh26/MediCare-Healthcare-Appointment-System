const mongoose = require('mongoose')

const ruleSchema = new mongoose.Schema(
  {
    weekdays: {
      type: [Number],
      required: true,
      validate: {
        validator: (days) =>
          days.length > 0 &&
          days.every((day) => Number.isInteger(day) && day >= 0 && day <= 6) &&
          new Set(days).size === days.length,
        message: 'Select at least one valid weekday.',
      },
    },
    startTime: {
      type: String,
      required: true,
      match: /^([01]\d|2[0-3]):[0-5]\d$/,
    },
    endTime: {
      type: String,
      required: true,
      match: /^([01]\d|2[0-3]):[0-5]\d$/,
    },
    durationMinutes: {
      type: Number,
      required: true,
      enum: [15, 30, 60],
    },
  },
  { _id: true },
)

const availabilitySchema = new mongoose.Schema(
  {
    doctorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
      index: true,
    },
    rules: {
      type: [ruleSchema],
      default: [],
    },
  },
  { timestamps: true },
)

module.exports = mongoose.model('Availability', availabilitySchema)
