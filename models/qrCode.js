import mongoose from "mongoose";
const { Schema } = mongoose;

const qrCodeSchema = new Schema({
    account_holder_name: {
        type: String,
        required: [true, "Account holder name is required"],
        trim: true,
        maxLength: [100, "Account holder cannot exceed 100 characters"]
    },
    admin_name: {
        type: String,
        required: [true, "Admin name is required"],
        trim: true,
        maxLength: [100, "Admin name cannot exceed 100 characters"]
    },
    upi_id: {
        type: String,
        required: [true, "UPI ID is required"],
        trim: true,
        maxLength: [100, "UPI ID cannot exceed 100 characters"]
    },
    description: {
        type: String,
        trim: true,
        maxLength: [500, "Description cannot exceed 500 characters"]
    },
    image_path: {
        type: String,
        required: [true, "QR Code image is required"],
        trim: true
    },
    is_primary: {
        type: Boolean,
        default: false
    },
    status: {
        type: String,
        enum: ['ACTIVE', 'INACTIVE'],
        default: 'ACTIVE'
    },
    created_by: {
        type: String,
        required: [true, "Created by is required"],
        trim: true
    },
    updated_by: {
        type: String,
        trim: true
    }
}, {
    timestamps: { createdAt: "created_at", updatedAt: "updated_at" }
});

qrCodeSchema.index({ is_primary: 1 });
qrCodeSchema.index({ status: 1 });
qrCodeSchema.index({ created_at: -1 });

qrCodeSchema.pre('save', async function (next) {
    if (this.is_primary && this.isModified('is_primary')) {
        await mongoose.model('QRCode').updateMany(
            { _id: { $ne: this._id }, is_primary: true },
            { $set: { is_primary: false } }
        );
    }
    next();
});

qrCodeSchema.statics.getPrimaryQRCode = function () {
    return this.findOne({ is_primary: true, status: 'ACTIVE' });
};

export default mongoose.model("QRCode", qrCodeSchema);