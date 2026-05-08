const Application = require("../models/Application");
const JobPost = require("../models/JobPost");

// @desc    Apply to a job
// @route   POST /api/v1/jobs/:jobId/apply
// @access  Job Seeker
const applyToJob = async (req, res, next) => {
  try {
    const job = await JobPost.findById(req.params.jobId);

    if (!job) {
      return res
        .status(404)
        .json({ success: false, message: "Job not found" });
    }

    // Check for duplicate application (also enforced by compound index)
    const existingApp = await Application.findOne({
      user: req.user._id,
      job: req.params.jobId,
    });

    if (existingApp) {
      return res
        .status(400)
        .json({ success: false, message: "You have already applied to this job" });
    }

    const application = await Application.create({
      user: req.user._id,
      job: req.params.jobId,
      coverLetter: req.body.coverLetter || "",
    });

    res.status(201).json({ success: true, application });
  } catch (error) {
    // Catch duplicate key error from compound index
    if (error.code === 11000) {
      return res
        .status(400)
        .json({ success: false, message: "You have already applied to this job" });
    }
    next(error);
  }
};

// @desc    Get applicants for a specific job (recruiter must own the job)
// @route   GET /api/v1/jobs/:jobId/applicants
// @access  Recruiter (owner)
const getApplicants = async (req, res, next) => {
  try {
    const job = await JobPost.findById(req.params.jobId);

    if (!job) {
      return res
        .status(404)
        .json({ success: false, message: "Job not found" });
    }

    // Check ownership
    if (job.createdBy.toString() !== req.user._id.toString()) {
      return res.status(403).json({
        success: false,
        message: "Not authorised to view applicants for this job",
      });
    }

    const applications = await Application.find({
      job: req.params.jobId,
    }).populate("user", "name email skills profilePicture");

    res.status(200).json({ success: true, applications });
  } catch (error) {
    next(error);
  }
};

// @desc    Get logged-in job seeker's applications
// @route   GET /api/v1/applications/my
// @access  Job Seeker
const getMyApplications = async (req, res, next) => {
  try {
    const applications = await Application.find({
      user: req.user._id,
    }).populate("job", "title company type status location");

    res.status(200).json({ success: true, applications });
  } catch (error) {
    next(error);
  }
};

// @desc    Update application status (recruiter must own the job)
// @route   PATCH /api/v1/applications/:id/status
// @access  Recruiter
const updateApplicationStatus = async (req, res, next) => {
  try {
    const { status } = req.body;

    if (!["pending", "shortlisted", "rejected"].includes(status)) {
      return res.status(400).json({
        success: false,
        message: "Status must be pending, shortlisted, or rejected",
      });
    }

    const application = await Application.findById(req.params.id).populate(
      "job"
    );

    if (!application) {
      return res
        .status(404)
        .json({ success: false, message: "Application not found" });
    }

    // Check that the recruiter owns the job this application belongs to
    if (
      application.job.createdBy.toString() !== req.user._id.toString()
    ) {
      return res.status(403).json({
        success: false,
        message: "Not authorised to update this application",
      });
    }

    application.status = status;
    await application.save();

    res.status(200).json({ success: true, application });
  } catch (error) {
    next(error);
  }
};

// @desc    Get all applications (admin only, paginated)
// @route   GET /api/v1/applications
// @access  Admin
const getAllApplications = async (req, res, next) => {
  try {
    const { page = 1, limit = 20 } = req.query;
    const skip = (parseInt(page) - 1) * parseInt(limit);

    const [applications, total] = await Promise.all([
      Application.find()
        .populate("user", "name email")
        .populate("job", "title company")
        .skip(skip)
        .limit(parseInt(limit))
        .sort({ appliedAt: -1 }),
      Application.countDocuments(),
    ]);

    res.status(200).json({
      success: true,
      total,
      page: parseInt(page),
      applications,
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  applyToJob,
  getApplicants,
  getMyApplications,
  updateApplicationStatus,
  getAllApplications,
};
