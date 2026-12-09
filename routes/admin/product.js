// Package Imports
import express from "express"

// Custom imports
import Tournament from '../../models/tournament.js';
import Product from '../../models/product.js';
import { isAdminLoggedIn } from "./admin.js";
import { syncTournamentPrizes } from "../../utils/tournamentPrizes.js";
import { isValidObjectId, pick, sendServerError } from "../../utils/adminHelpers.js";

const router = express.Router();

const PRODUCT_TYPES = ['GOLD', 'SILVER'];
// The tournament link (and the winning codes generated from quantity/weight/type)
// is fixed at creation time, so only descriptive fields are editable afterwards.
const EDITABLE_FIELDS = ['name', 'description', 'logo'];

// Resolve the tournaments that reference each product, with ONE query for the
// whole page. The Tournament.products array is the source of truth; the
// `tournamentName` string stored on the product is only a creation-time snapshot.
const withTournaments = async (products) => {
    const ids = products.map((p) => p._id);
    const tournaments = ids.length
        ? await Tournament.find({ products: { $in: ids } }, 'name products').lean()
        : [];
    const byProduct = new Map();
    for (const t of tournaments) {
        for (const pid of t.products || []) {
            const key = String(pid);
            if (!byProduct.has(key)) byProduct.set(key, []);
            byProduct.get(key).push({ _id: t._id, name: t.name });
        }
    }
    return products.map((p) => {
        const linked = byProduct.get(String(p._id)) || [];
        return {
            ...p,
            tournaments: linked,
            tournamentId: linked[0]?._id || '',
            // Prefer the live name; fall back to the snapshot so renamed/deleted
            // tournaments are still identifiable in the UI.
            tournamentName: linked.length ? linked.map((t) => t.name).join(', ') : (p.tournamentName || ''),
            tournamentMissing: linked.length === 0,
        };
    });
};

// create a product
router.post('/create', isAdminLoggedIn, async (req, res) => {
    try {
        const { tournamentId, name, description, logo, type } = req.body || {};
        const weight = Number(req.body?.weight);
        const quantity = Number(req.body?.quantity);

        if (!isValidObjectId(tournamentId)) {
            return res.status(400).json({ success: false, message: "A valid tournament must be selected" });
        }
        if (!PRODUCT_TYPES.includes(type)) {
            return res.status(400).json({ success: false, message: "Type must be GOLD or SILVER" });
        }
        if (!Number.isFinite(weight) || weight <= 0) {
            return res.status(400).json({ success: false, message: "Weight must be a positive number" });
        }
        // Quantity drives a loop that generates winning codes, so it must be a sane integer.
        if (!Number.isInteger(quantity) || quantity < 0 || quantity > 10000) {
            return res.status(400).json({ success: false, message: "Quantity must be a whole number between 0 and 10000" });
        }

        // Validate the tournament up front so a product is never saved without one.
        const tournament = await Tournament.findById(tournamentId, 'name').lean();
        if (!tournament) {
            return res.status(404).json({ success: false, message: 'Tournament not found' });
        }

        // Create a new product
        const newProduct = new Product({
            name,
            description,
            logo,
            weight,
            type,
            quantity,
            tournamentName: tournament.name,
        });

        // Generate unique winning codes for the products
        let winningCodeList = { GOLD: [], SILVER: [] };
        for (let i = 0; i < quantity; i++) {
            const timestamp = Date.now();
            const randomSuffix = Math.random().toString(36).substring(2, 8);
            const code = `${type}_${weight}_${timestamp}_${randomSuffix}`;
            winningCodeList?.[type]?.push(code);
        }
        const savedProduct = await newProduct.save();

        // Add the product ID to the tournaments array
        const updatedTournament = await Tournament.findByIdAndUpdate(
            tournamentId,
            {
                $push: {
                    'winning_codes.gold': { $each: winningCodeList.GOLD },
                    'winning_codes.silver': { $each: winningCodeList.SILVER }
                },
                $addToSet: {
                    products: savedProduct._id,
                }
            },
            { new: true, runValidators: true }
        ).select('_id');

        if (!updatedTournament) {
            // Tournament vanished between the check and the update: don't keep an orphan product.
            await Product.deleteOne({ _id: savedProduct._id }).catch(() => {});
            return res.status(404).json({ success: false, message: 'Tournament not found' });
        }

        // Tickets may already be generated: hand the new codes to code-less prize tickets
        // and refresh the tournament's gold/silver gram totals. The product is saved either way.
        try {
            await syncTournamentPrizes(tournamentId);
        } catch (syncErr) {
            console.error(`Failed to sync prize tickets for tournament ${tournamentId}:`, syncErr);
        }

        const [data] = await withTournaments([savedProduct.toObject()]);
        res.status(201).json({
            success: true,
            message: 'Product created and added to the Tournament successfully',
            data
        });
    } catch (err) {
        sendServerError(res, err, 'Failed to create product', 'create product');
    }
});

// Route to get all products (with their tournament names resolved)
router.get('/', isAdminLoggedIn, async (req, res) => {
    try {
        const products = await Product.find()
            .sort({ createdAt: -1 }) // Sort by latest created
            .lean();

        res.status(200).json({
            success: true,
            message: 'Products fetched successfully',
            data: await withTournaments(products),
        });
    } catch (err) {
        sendServerError(res, err, 'Failed to fetch products', 'list products');
    }

});

// Get Product
router.get('/:productId', isAdminLoggedIn, async (req, res) => {
    try {
        const { productId } = req.params;
        if (!isValidObjectId(productId)) {
            return res.status(400).json({ success: false, message: 'Invalid product id' });
        }
        const product = await Product.findById(productId).lean();

        if (!product) {
            return res.status(404).json({ success: false, message: 'Product not found' });
        }

        const [data] = await withTournaments([product]);
        res.status(200).json({
            success: true,
            message: 'Product fetched successfully',
            data,
        });
    } catch (err) {
        sendServerError(res, err, 'Failed to fetch product', 'get product');
    }
});


// Route to update a product
router.put('/:productId', isAdminLoggedIn, async (req, res) => {
    try {
        const { productId } = req.params;
        if (!isValidObjectId(productId)) {
            return res.status(400).json({ success: false, message: 'Invalid product id' });
        }
        const updates = pick(req.body, EDITABLE_FIELDS);
        for (const [key, value] of Object.entries(updates)) {
            if (typeof value !== 'string' || !value.trim()) {
                return res.status(400).json({ success: false, message: `${key} must be a non-empty string` });
            }
        }

        const updatedProduct = await Product.findByIdAndUpdate(
            productId,
            { $set: updates },
            { new: true, runValidators: true }
        ).lean();

        if (!updatedProduct) {
            return res.status(404).json({ success: false, message: 'Product not found' });
        }

        const [data] = await withTournaments([updatedProduct]);
        res.status(200).json({
            success: true,
            message: 'Product updated successfully',
            data,
        });
    } catch (err) {
        sendServerError(res, err, 'Failed to update product', 'update product');
    }
});

// Route to delete a product
router.delete('/:productId', isAdminLoggedIn, async (req, res) => {
    try {
        const { productId } = req.params;
        if (!isValidObjectId(productId)) {
            return res.status(400).json({ success: false, message: 'Invalid product id' });
        }
        const deletedProduct = await Product.findByIdAndDelete(productId);
        if (!deletedProduct) {
            return res.status(404).json({ success: false, message: 'Product not found' });
        }
        // Remove the dangling reference. Winning codes already generated for this
        // product stay on the tournament: prize tickets may already carry them.
        await Tournament.updateMany({ products: deletedProduct._id }, { $pull: { products: deletedProduct._id } });

        res.status(200).json({
            success: true,
            message: 'Product deleted successfully',
            data: deletedProduct,
        });
    } catch (err) {
        sendServerError(res, err, 'Failed to delete product', 'delete product');
    }
});

export { router as productRoute };
