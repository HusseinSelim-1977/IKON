const mongoose = require("mongoose");

const jobPostSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, "Please add a job title"],
      trim: true,
    },
    company: {
      type: String,
      required: [true, "Please add a company name"],
      trim: true,
    },
    description: {
      type: String,
      required: [true, "Please add a job description"],
    },
    requirements: {
      type: [String],
      required: [true, "Please add job requirements"],
    },
    location: {
      type: String,
      required: [true, "Please add a location"],
    },
    type: {
      type: String,
      enum: ["full-time", "part-time", "internship"],
      required: [true, "Please specify the job type"],
    },
    salary: {
      type: Number,
    },
    category: {
      type: String,
      enum: ["Frontend", "Backend", "AI/ML", "DevOps", "Data Engineering", "Other"],
      default: "Other",
    },
    status: {
      type: String,
      enum: ["open", "closed"],
      default: "open",
    },
    totalSlots: {
      type: Number,
      default: 1,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model("JobPost", jobPostSchema);
