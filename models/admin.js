import mongoose from 'mongoose';

// SECURITY ISSUE: PHASE 1 AUDIT (May 30, 2026)
// CRITICAL VULNERABILITY: Admin passwords stored in plaintext (not hashed)
// Impact: Database compromise exposes all admin passwords
// Solution: Implement bcryptjs hashing with pre-save hook
// Reference: See phase1-standalone.html and phase1-issues.html for detailed solution

const adminSchema = new mongoose.Schema({
  username: {
    type: String,
    required: true,
    unique: true,
    trim: true
  },
  password: {
    type: String,
    required: true,
    trim: true,
    minLength: 10,
  },
},
  {
    timestamps: { created_at: "created_at", updated_at: "updated_at" },
  }
);

// SECURITY ISSUE: Direct string comparison without hashing
// This method compares plaintext passwords - should use bcrypt.compare()
// Phase 1 Audit Finding: Line 23 - Direct comparison is insecure
adminSchema.methods.matchPassword = function (enteredPassword) {
  return enteredPassword === this.password;
};

export default mongoose.model('Admin', adminSchema);

