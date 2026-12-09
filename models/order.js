// Package Imports
import mongoose from "mongoose";
const { Schema, Types } = mongoose;

// Order Item Schema for products in the order
const orderItemSchema = new Schema({
    productId: { type: Types.ObjectId, ref: 'Product', required: false }, // Optional for simple Gold/Silver products
    productType: { type: String, enum: ['GOLD', 'SILVER'], required: true },
    weight: { type: Number, required: true }, // in grams
    pricePerGram: { type: Number, required: true },
    quantity: { type: Number, required: true, min: 1 },
    totalAmount: { type: Number, required: true }, // weight * pricePerGram * quantity
    logo: { type: String }
});

// Delivery Address Schema
const deliveryAddressSchema = new Schema({
    fullName: { type: String, required: true, trim: true },
    phoneNumber: { type: String, required: true, trim: true },
    addressLine1: { type: String, required: true, trim: true },
    addressLine2: { type: String, trim: true },
    city: { type: String, required: true, trim: true },
    state: { type: String, required: true, trim: true },
    pincode: { type: String, required: true, trim: true },
    country: { type: String, default: 'India', trim: true }
});

// Payment Details Schema
const paymentSchema = new Schema({
    method: { type: String, enum: ['QR_CODE', 'UPI', 'BANK_TRANSFER'], default: 'QR_CODE' },
    transactionId: { type: String, trim: true },
    paymentProof: { type: String }, // image/document URL
    qrCodeData: { type: String }, // QR code content
    amount: { type: Number, required: true },
    status: { 
        type: String, 
        enum: ['PENDING', 'COMPLETED', 'FAILED', 'VERIFIED'], 
        default: 'PENDING' 
    },
    verifiedBy: { type: Types.ObjectId, ref: 'Admin' },
    verifiedAt: { type: Date },
    paymentDate: { type: Date }
});

// Order Status History Schema
const statusHistorySchema = new Schema({
    status: { 
        type: String, 
        enum: ['INITIATED', 'APPROVED', 'PAYMENT_PENDING', 'PAYMENT_VERIFIED', 'READY_FOR_DELIVERY', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED'],
        required: true 
    },
    updatedBy: { type: Types.ObjectId, ref: 'Admin' },
    updatedAt: { type: Date, default: Date.now },
    notes: { type: String, trim: true },
    notificationSent: { type: Boolean, default: false }
});

// Main Order Schema
const orderSchema = new Schema({
    orderId: { type: String, unique: true, required: true }, // Custom order ID (e.g., ORD-2025-001)
    userId: { type: Types.ObjectId, ref: 'User', required: true },
    
    // Order Items
    items: [orderItemSchema],
    
    // Pricing
    subtotal: { type: Number, required: true },
    tax: { type: Number, default: 0 },
    deliveryCharge: { type: Number, default: 0 },
    discount: { type: Number, default: 0 },
    totalAmount: { type: Number, required: true },
    
    // Order Status
    status: { 
        type: String, 
        enum: ['INITIATED', 'APPROVED', 'PAYMENT_PENDING', 'PAYMENT_VERIFIED', 'READY_FOR_DELIVERY', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED'],
        default: 'INITIATED' 
    },
    statusHistory: [statusHistorySchema],
    
    // Delivery Information
    deliveryAddress: deliveryAddressSchema,
    expectedDeliveryDate: { type: Date },
    actualDeliveryDate: { type: Date },
    deliveryAgent: {
        name: { type: String, trim: true },
        contact: { type: String, trim: true },
        assignedAt: { type: Date }
    },
    
    // Payment Information
    payment: paymentSchema,
    
    // Admin Actions
    approvedBy: { type: Types.ObjectId, ref: 'Admin' },
    approvedAt: { type: Date },
    
    // Additional Information
    notes: { type: String, trim: true },
    cancellationReason: { type: String, trim: true },
    cancelledBy: { type: Types.ObjectId, refPath: 'cancelledByType' },
    cancelledByType: { type: String, enum: ['User', 'Admin'] },
    cancelledAt: { type: Date },
    
    // Tracking
    trackingId: { type: String, trim: true },
    isActive: { type: Boolean, default: true }
},
{
    timestamps: { createdAt: "created_at", updatedAt: "updated_at" },
});

// Indexes for better performance
orderSchema.index({ orderId: 1 }, { unique: true });
orderSchema.index({ userId: 1 });
orderSchema.index({ status: 1 });
orderSchema.index({ created_at: -1 });
orderSchema.index({ 'payment.status': 1 });

// Pre-save middleware to generate order ID
orderSchema.pre('save', async function(next) {
    if (this.isNew && !this.orderId) {
        const year = new Date().getFullYear();
        const count = await mongoose.model('Order').countDocuments();
        this.orderId = `ORD-${year}-${String(count + 1).padStart(4, '0')}`;
    }
    
    // Update total amount calculation
    this.totalAmount = this.subtotal + this.tax + this.deliveryCharge - this.discount;
    
    next();
});

// Export Model
export default mongoose.model("Order", orderSchema);