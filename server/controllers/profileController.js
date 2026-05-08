const User = require("../models/User");
const bcrypt = require("bcryptjs");
const hf = require("../services/hfService");

// @desc    Get logged-in user's profile
// @route   GET /api/v1/profile
// @access  Private
const getProfile = async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id);

    res.status(200).json({
      success: true,
      user: {
        _id: user._id,
        name: user.name,
        email: user.email,
        bio: user.bio,
        skills: user.skills,
        profilePicture: user.profilePicture,
        role: user.role,
        status: user.status,
      },
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Update logged-in user's profile
// @route   PATCH /api/v1/profile
// @access  Private
const updateProfile = async (req, res, next) => {
  try {
    const allowedFields = ["name", "bio", "profilePicture"];
    const updates = {};

    allowedFields.forEach((field) => {
      if (req.body[field] !== undefined) {
        updates[field] = req.body[field];
      }
    });

    const user = await User.findByIdAndUpdate(req.user._id, updates, {
      new: true,
      runValidators: true,
    });

    res.status(200).json({ success: true, user });
  } catch (error) {
    next(error);
  }
};

// @desc    Change password while logged in
// @route   PATCH /api/v1/profile/change-password
// @access  Private
const changePassword = async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body;

    if (!currentPassword || !newPassword) {
      return res.status(400).json({
        success: false,
        message: "Please provide current password and new password",
      });
    }

    if (newPassword.length < 6) {
      return res.status(400).json({
        success: false,
        message: "New password must be at least 6 characters",
      });
    }

    const user = await User.findById(req.user._id).select("+password");

    const isMatch = await user.matchPassword(currentPassword);
    if (!isMatch) {
      return res
        .status(401)
        .json({ success: false, message: "Current password is incorrect" });
    }

    user.password = newPassword;
    await user.save();

    res
      .status(200)
      .json({ success: true, message: "Password updated successfully" });
  } catch (error) {
    next(error);
  }
};

// @desc    Extract skills from user bio using HuggingFace NER
// @route   POST /api/v1/profile/extract-skills
// @access  Job Seeker
const extractSkills = async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id);

    if (!user.bio || user.bio.trim() === "") {
      return res
        .status(400)
        .json({ success: false, message: "Bio is empty. Update your profile first." });
    }

    try {
      const result = await hf.tokenClassification({
        model: "dslim/bert-base-NER",
        inputs: user.bio,
      });

      // Filter for B-MISC, I-MISC, and B-ORG tags (technologies and organisations)
      const relevantTags = ["B-MISC", "I-MISC", "B-ORG"];
      const extractedSkills = result
        .filter((entity) => relevantTags.includes(entity.entity_group))
        .map((entity) => entity.word.replace(/^##/, "").trim())
        .filter((word) => word.length > 1);

      // Deduplicate
      const cleanSkills = [...new Set(extractedSkills)];

      user.skills = cleanSkills;
      await user.save();

      res.status(200).json({
        success: true,
        skills: cleanSkills,
        extracted: cleanSkills,
      });
    } catch (hfError) {
      console.error("HuggingFace NER error:", hfError);
      // Graceful failure: return existing skills unchanged
      res.status(200).json({
        success: true,
        skills: user.skills,
        extracted: user.skills,
      });
    }
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getProfile,
  updateProfile,
  changePassword,
  extractSkills,
};
