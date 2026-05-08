const express = require("express");
const router = express.Router();
const {
  getAllJobs,
  createJob,
  getRecommendedJobs,
  getMyJobs,
  getSavedJobs,
  getJobById,
  updateJob,
  deleteJob,
  toggleSaveJob,
} = require("../controllers/jobController");
const {
  applyToJob,
  getApplicants,
} = require("../controllers/applicationController");
const { protect, authorize } = require("../middleware/auth");

// Public routes
router.get("/", getAllJobs);

// Protected routes — order matters (specific before :id)
router.get("/recommended", protect, authorize("jobSeeker"), getRecommendedJobs);
router.get("/my-jobs", protect, authorize("recruiter"), getMyJobs);
router.get("/saved", protect, authorize("jobSeeker"), getSavedJobs);

router.post("/", protect, authorize("recruiter"), createJob);

// Routes with :id parameter
router.get("/:id", getJobById);
router.patch("/:id", protect, authorize("recruiter"), updateJob);
router.delete("/:id", protect, authorize("recruiter", "admin"), deleteJob);

// Save / bookmark
router.post("/:id/save", protect, authorize("jobSeeker"), toggleSaveJob);

// Application routes nested under jobs
router.post("/:jobId/apply", protect, authorize("jobSeeker"), applyToJob);
router.get("/:jobId/applicants", protect, authorize("recruiter"), getApplicants);

module.exports = router;
