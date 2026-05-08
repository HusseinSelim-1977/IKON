const JobPost = require("../models/JobPost");
const User = require("../models/User");
const hf = require("../services/hfService");

// Helper: classify job category using HuggingFace zero-shot
const classifyJobCategory = async (description) => {
  try {
    const result = await hf.zeroShotClassification({
      model: "facebook/bart-large-mnli",
      inputs: [description],
      parameters: {
        candidate_labels: [
          "Frontend",
          "Backend",
          "AI/ML",
          "DevOps",
          "Data Engineering",
          "Other",
        ],
      },
    });
    return result[0].labels[0];
  } catch (error) {
    console.error("HuggingFace classification error:", error);
    return "Other";
  }
};

// Helper: compute cosine similarity
const cosineSimilarity = (vecA, vecB) => {
  const dot = vecA.reduce((sum, a, i) => sum + a * vecB[i], 0);
  const magA = Math.sqrt(vecA.reduce((sum, a) => sum + a * a, 0));
  const magB = Math.sqrt(vecB.reduce((sum, b) => sum + b * b, 0));
  if (magA === 0 || magB === 0) return 0;
  return dot / (magA * magB);
};

// @desc    Get all jobs (public, paginated, filterable)
// @route   GET /api/v1/jobs
// @access  Public
const getAllJobs = async (req, res, next) => {
  try {
    const {
      keyword,
      location,
      type,
      status,
      page = 1,
      limit = 10,
    } = req.query;

    const filter = {};
    if (keyword) {
      filter.$or = [
        { title: { $regex: keyword, $options: "i" } },
        { company: { $regex: keyword, $options: "i" } },
        { description: { $regex: keyword, $options: "i" } },
      ];
    }
    if (location) filter.location = { $regex: location, $options: "i" };
    if (type) filter.type = type;
    if (status) filter.status = status;

    const skip = (parseInt(page) - 1) * parseInt(limit);

    const [jobs, total] = await Promise.all([
      JobPost.find(filter)
        .populate("createdBy", "name email")
        .skip(skip)
        .limit(parseInt(limit))
        .sort({ createdAt: -1 }),
      JobPost.countDocuments(filter),
    ]);

    res.status(200).json({
      success: true,
      total,
      page: parseInt(page),
      jobs,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Create a new job post (with AI category classification)
// @route   POST /api/v1/jobs
// @access  Recruiter (approved)
const createJob = async (req, res, next) => {
  try {
    // Check recruiter is approved
    if (req.user.status !== "approved") {
      return res.status(403).json({
        success: false,
        message:
          "Your account is pending approval. Wait for admin approval before posting jobs.",
      });
    }

    const { title, company, description, requirements, location, type, salary, totalSlots } =
      req.body;

    // AI classification
    const category = await classifyJobCategory(description);

    const job = await JobPost.create({
      title,
      company,
      description,
      requirements,
      location,
      type,
      salary,
      totalSlots,
      category,
      createdBy: req.user._id,
    });

    res.status(201).json({ success: true, job });
  } catch (error) {
    next(error);
  }
};

// @desc    Get AI-recommended jobs for a job seeker
// @route   GET /api/v1/jobs/recommended
// @access  Job Seeker
const getRecommendedJobs = async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id);
    const jobs = await JobPost.find({ status: "open" }).populate(
      "createdBy",
      "name email"
    );

    if (!user.skills || user.skills.length === 0 || jobs.length === 0) {
      return res.status(200).json({ success: true, jobs });
    }

    const studentText = user.skills.join(", ");
    const jobTexts = jobs.map(
      (job) => `${job.title} ${job.requirements.join(", ")}`
    );

    try {
      const embeddings = await hf.featureExtraction({
        model: "sentence-transformers/all-MiniLM-L6-v2",
        inputs: [studentText, ...jobTexts],
      });

      const studentVector = embeddings[0];
      const scoredJobs = jobs.map((job, index) => {
        const jobVector = embeddings[index + 1];
        const score = cosineSimilarity(studentVector, jobVector);
        return {
          ...job.toObject(),
          score: parseFloat(score.toFixed(4)),
        };
      });

      scoredJobs.sort((a, b) => b.score - a.score);

      res.status(200).json({ success: true, jobs: scoredJobs });
    } catch (hfError) {
      console.error("HuggingFace embedding error:", hfError);
      // Graceful failure: return all open jobs without scores
      res.status(200).json({ success: true, jobs });
    }
  } catch (error) {
    next(error);
  }
};

// @desc    Get jobs created by logged-in recruiter
// @route   GET /api/v1/jobs/my-jobs
// @access  Recruiter
const getMyJobs = async (req, res, next) => {
  try {
    const jobs = await JobPost.find({ createdBy: req.user._id }).sort({
      createdAt: -1,
    });

    res.status(200).json({ success: true, jobs });
  } catch (error) {
    next(error);
  }
};

// @desc    Get saved/bookmarked jobs
// @route   GET /api/v1/jobs/saved
// @access  Job Seeker
const getSavedJobs = async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id).populate({
      path: "savedJobs",
      populate: { path: "createdBy", select: "name email" },
    });

    res.status(200).json({ success: true, jobs: user.savedJobs });
  } catch (error) {
    next(error);
  }
};

// @desc    Get single job by ID
// @route   GET /api/v1/jobs/:id
// @access  Public
const getJobById = async (req, res, next) => {
  try {
    const job = await JobPost.findById(req.params.id).populate(
      "createdBy",
      "name email"
    );

    if (!job) {
      return res
        .status(404)
        .json({ success: false, message: "Job not found" });
    }

    res.status(200).json({ success: true, job });
  } catch (error) {
    next(error);
  }
};

// @desc    Update a job post (re-classify category if description changed)
// @route   PATCH /api/v1/jobs/:id
// @access  Recruiter (owner)
const updateJob = async (req, res, next) => {
  try {
    let job = await JobPost.findById(req.params.id);

    if (!job) {
      return res
        .status(404)
        .json({ success: false, message: "Job not found" });
    }

    // Check ownership
    if (job.createdBy.toString() !== req.user._id.toString()) {
      return res
        .status(403)
        .json({ success: false, message: "Not authorised to edit this job" });
    }

    // Check recruiter is approved
    if (req.user.status !== "approved") {
      return res.status(403).json({
        success: false,
        message:
          "Your account is pending approval. Wait for admin approval before editing jobs.",
      });
    }

    // If description is updated, re-classify
    if (req.body.description && req.body.description !== job.description) {
      req.body.category = await classifyJobCategory(req.body.description);
    }

    job = await JobPost.findByIdAndUpdate(req.params.id, req.body, {
      new: true,
      runValidators: true,
    });

    res.status(200).json({ success: true, job });
  } catch (error) {
    next(error);
  }
};

// @desc    Delete a job post
// @route   DELETE /api/v1/jobs/:id
// @access  Recruiter (owner) / Admin
const deleteJob = async (req, res, next) => {
  try {
    const job = await JobPost.findById(req.params.id);

    if (!job) {
      return res
        .status(404)
        .json({ success: false, message: "Job not found" });
    }

    // Admin can delete any job; recruiter can only delete own
    if (
      req.user.role !== "admin" &&
      job.createdBy.toString() !== req.user._id.toString()
    ) {
      return res
        .status(403)
        .json({ success: false, message: "Not authorised to delete this job" });
    }

    await JobPost.findByIdAndDelete(req.params.id);

    res.status(200).json({ success: true, message: "Job deleted" });
  } catch (error) {
    next(error);
  }
};

// @desc    Toggle save/bookmark a job
// @route   POST /api/v1/jobs/:id/save
// @access  Job Seeker
const toggleSaveJob = async (req, res, next) => {
  try {
    const job = await JobPost.findById(req.params.id);

    if (!job) {
      return res
        .status(404)
        .json({ success: false, message: "Job not found" });
    }

    if (job.status !== "open") {
      return res
        .status(400)
        .json({ success: false, message: "Cannot save a closed job" });
    }

    const user = await User.findById(req.user._id);
    const jobIndex = user.savedJobs.indexOf(req.params.id);

    if (jobIndex > -1) {
      // Already saved — remove
      user.savedJobs.splice(jobIndex, 1);
      await user.save();
      return res
        .status(200)
        .json({ success: true, message: "Job removed from saved", saved: false });
    } else {
      // Not saved — add
      user.savedJobs.push(req.params.id);
      await user.save();
      return res
        .status(200)
        .json({ success: true, message: "Job saved", saved: true });
    }
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getAllJobs,
  createJob,
  getRecommendedJobs,
  getMyJobs,
  getSavedJobs,
  getJobById,
  updateJob,
  deleteJob,
  toggleSaveJob,
};
