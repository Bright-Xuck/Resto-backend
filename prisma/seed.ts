import "dotenv/config";
import argon2 from "argon2";
import { prisma } from "../src/config/prisma.ts";

// Passwords for the demo accounts. Override with env variables in .env.
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD ?? "AdminPass123!";
const DEMO_PASSWORD = process.env.SEED_PASSWORD ?? "Password123!";

// Fixed UUIDs make the seed safe to run more than once.
const adminIds = {
	superAdmin: "0a000000-0000-4000-8000-000000000001",
	verifier: "0a000000-0000-4000-8000-000000000002",
	support: "0a000000-0000-4000-8000-000000000003",
	finance: "0a000000-0000-4000-8000-000000000004",
	analyst: "0a000000-0000-4000-8000-000000000005",
};

const customerIds = {
	alice: "0b000000-0000-4000-8000-000000000001",
	bob: "0b000000-0000-4000-8000-000000000002",
};

const merchantIds = {
	mamaNgo: "0c000000-0000-4000-8000-000000000001",
	chezTino: "0c000000-0000-4000-8000-000000000002",
	newbie: "0c000000-0000-4000-8000-000000000003",
};

const riderIds = {
	paul: "0d000000-0000-4000-8000-000000000001",
	eric: "0d000000-0000-4000-8000-000000000002",
};

const restaurantIds = {
	mamaNgo: "0e000000-0000-4000-8000-000000000001",
	chezTino: "0e000000-0000-4000-8000-000000000002",
};

const menuItemIds = {
	ndole: "0f000000-0000-4000-8000-000000000001",
	pouletDg: "0f000000-0000-4000-8000-000000000002",
	eru: "0f000000-0000-4000-8000-000000000003",
	beignets: "0f000000-0000-4000-8000-000000000004",
};

const orderIds = {
	completed: "10000000-0000-4000-8000-000000000001",
	inDelivery: "10000000-0000-4000-8000-000000000002",
	placed: "10000000-0000-4000-8000-000000000003",
};

const optionGroupIds = {
	ndolePortion: "18000000-0000-4000-8000-000000000001",
	ndoleSpice: "18000000-0000-4000-8000-000000000002",
	pouletSide: "18000000-0000-4000-8000-000000000003",
};

const optionIds = {
	ndoleRegular: "19000000-0000-4000-8000-000000000001",
	ndoleLarge: "19000000-0000-4000-8000-000000000002",
	ndoleMild: "19000000-0000-4000-8000-000000000003",
	ndoleHot: "19000000-0000-4000-8000-000000000004",
	pouletPlantain: "19000000-0000-4000-8000-000000000005",
	pouletFries: "19000000-0000-4000-8000-000000000006",
};

const addressIds = {
	aliceHome: "1a000000-0000-4000-8000-000000000001",
	aliceWork: "1a000000-0000-4000-8000-000000000002",
	bobHome: "1a000000-0000-4000-8000-000000000003",
};

const orderItemIds = {
	completedNdole: "1b000000-0000-4000-8000-000000000001",
	inDeliveryNdole: "1b000000-0000-4000-8000-000000000002",
	placedBeignets: "1b000000-0000-4000-8000-000000000003",
};

const favouriteIds = {
	aliceRestaurant: "1c000000-0000-4000-8000-000000000001",
	aliceItem: "1c000000-0000-4000-8000-000000000002",
	bobRestaurant: "1c000000-0000-4000-8000-000000000003",
};

const notificationIds = {
	aliceOrder: "1d000000-0000-4000-8000-000000000001",
	alicePayment: "1d000000-0000-4000-8000-000000000002",
	bobOrder: "1d000000-0000-4000-8000-000000000003",
};

const supportTicketId = "1e000000-0000-4000-8000-000000000001";

const walletIds = {
	alice: "11000000-0000-4000-8000-000000000001",
	bob: "11000000-0000-4000-8000-000000000002",
	mamaNgo: "11000000-0000-4000-8000-000000000003",
	chezTino: "11000000-0000-4000-8000-000000000004",
	paul: "11000000-0000-4000-8000-000000000005",
	eric: "11000000-0000-4000-8000-000000000006",
};

// Creates the admin accounts, one per sub-role, so every guard can be tested.
async function seedAdmins() {
	const adminHash = await argon2.hash(ADMIN_PASSWORD);

	await prisma.user.createMany({
		skipDuplicates: true,
		data: [
			{
				id: adminIds.superAdmin,
				type: "ADMIN",
				adminRole: "SUPER_ADMIN",
				email: process.env.ADMIN_EMAIL ?? "admin@resto.local",
				passwordHash: adminHash,
				fullName: "Super Admin",
				locale: "en",
			},
			{
				id: adminIds.verifier,
				type: "ADMIN",
				adminRole: "VERIFIER",
				email: "verifier@resto.local",
				passwordHash: adminHash,
				fullName: "Bih Clarisse",
				locale: "fr",
			},
			{
				id: adminIds.support,
				type: "ADMIN",
				adminRole: "SUPPORT",
				email: "support@resto.local",
				passwordHash: adminHash,
				fullName: "Tchoumi Arnaud",
				locale: "fr",
			},
			{
				id: adminIds.finance,
				type: "ADMIN",
				adminRole: "FINANCE",
				email: "finance@resto.local",
				passwordHash: adminHash,
				fullName: "Ngono Marie",
				locale: "fr",
			},
			{
				id: adminIds.analyst,
				type: "ADMIN",
				adminRole: "ANALYST",
				email: "analyst@resto.local",
				passwordHash: adminHash,
				fullName: "Fotso Yannick",
				locale: "en",
			},
		],
	});
}

// Creates customers, merchants and riders used by the admin demo data.
async function seedPeople() {
	const userHash = await argon2.hash(DEMO_PASSWORD);

	await prisma.user.createMany({
		skipDuplicates: true,
		data: [
			{
				id: customerIds.alice,
				type: "CUSTOMER",
				email: "alice@example.com",
				phone: "+237677000001",
				phoneVerifiedAt: new Date(),
				passwordHash: userHash,
				fullName: "Alice Mbarga",
				locale: "fr",
			},
			{
				id: customerIds.bob,
				type: "CUSTOMER",
				email: "bob@example.com",
				phone: "+237677000002",
				phoneVerifiedAt: new Date(),
				passwordHash: userHash,
				fullName: "Bob Nkeng",
				locale: "en",
			},
			{
				id: merchantIds.mamaNgo,
				type: "MERCHANT",
				email: "mamango@example.com",
				phone: "+237677000003",
				phoneVerifiedAt: new Date(),
				passwordHash: userHash,
				fullName: "Mama Ngo",
				locale: "fr",
			},
			{
				id: merchantIds.chezTino,
				type: "MERCHANT",
				email: "cheztino@example.com",
				phone: "+237677000004",
				phoneVerifiedAt: new Date(),
				passwordHash: userHash,
				fullName: "Tino Fotso",
				locale: "fr",
			},
			{
				id: merchantIds.newbie,
				type: "MERCHANT",
				email: "rose@example.com",
				phone: "+237677000007",
				phoneVerifiedAt: new Date(),
				passwordHash: userHash,
				fullName: "Ateba Rose",
				locale: "fr",
			},
			{
				id: riderIds.paul,
				type: "RIDER",
				email: "paul@example.com",
				phone: "+237677000005",
				phoneVerifiedAt: new Date(),
				passwordHash: userHash,
				fullName: "Paul Etoundi",
				locale: "fr",
			},
			{
				id: riderIds.eric,
				type: "RIDER",
				email: "eric@example.com",
				phone: "+237677000006",
				phoneVerifiedAt: new Date(),
				passwordHash: userHash,
				fullName: "Eric Njoya",
				locale: "en",
			},
		],
	});

	// Rider profiles carry the vehicle and verification state shown in the admin app.
	await prisma.riderProfile.createMany({
		skipDuplicates: true,
		data: [
			{
				userId: riderIds.paul,
				vehicleType: "MOTORCYCLE",
				verificationStatus: "APPROVED",
			},
			{
				userId: riderIds.eric,
				vehicleType: "BICYCLE",
				verificationStatus: "PENDING",
			},
		],
	});
}

// Creates pending and approved applications so the review screens have data.
async function seedApplications() {
	await prisma.merchantApplication.createMany({
		skipDuplicates: true,
		data: [
			{
				id: "12000000-0000-4000-8000-000000000001",
				userId: merchantIds.mamaNgo,
				restaurantName: "Chez Mama Ngo",
				category: "Local dishes",
				phone: "+237677000003",
				address: "Mvog-Mbi, Yaounde",
				status: "APPROVED",
				decisionNote: "Documents checked and approved.",
				reviewedById: adminIds.verifier,
				reviewedAt: new Date(),
			},
			{
				id: "12000000-0000-4000-8000-000000000002",
				userId: merchantIds.chezTino,
				restaurantName: "Chez Tino Grill",
				category: "Grill",
				phone: "+237677000004",
				address: "Bonapriso, Douala",
				status: "PENDING",
			},
			{
				id: "12000000-0000-4000-8000-000000000003",
				userId: merchantIds.newbie,
				restaurantName: "Rose Fast Food",
				category: "Fast food",
				phone: "+237677000007",
				address: "Bastos, Yaounde",
				status: "PENDING",
			},
		],
	});

	await prisma.riderApplication.createMany({
		skipDuplicates: true,
		data: [
			{
				id: "13000000-0000-4000-8000-000000000001",
				userId: riderIds.paul,
				vehicleType: "MOTORCYCLE",
				status: "APPROVED",
				decisionNote: "Licence and bike papers verified.",
				reviewedById: adminIds.verifier,
				reviewedAt: new Date(),
			},
			{
				id: "13000000-0000-4000-8000-000000000002",
				userId: riderIds.eric,
				vehicleType: "BICYCLE",
				status: "PENDING",
			},
		],
	});
}

// Creates two restaurants and a small menu, including one flagged item.
// Upserts are used so re-running the seed refreshes the demo content.
async function seedCatalog() {
	await prisma.restaurant.upsert({
		where: { id: restaurantIds.mamaNgo },
		update: {
			name: "Chez Mama Ngo",
			category: "Local dishes",
			description: "Home-style Cameroonian dishes cooked fresh every day.",
			imageUrl: "https://images.example.com/restaurants/mama-ngo.jpg",
			address: "Mvog-Mbi, Yaounde",
			isOpen: true,
			offersDelivery: true,
			offersPickup: true,
			minOrderFcfa: 1000,
			deliveryFeeFcfa: 1000,
			deliveryRadiusKm: 8,
		},
		create: {
			id: restaurantIds.mamaNgo,
			ownerId: merchantIds.mamaNgo,
			name: "Chez Mama Ngo",
			category: "Local dishes",
			description: "Home-style Cameroonian dishes cooked fresh every day.",
			imageUrl: "https://images.example.com/restaurants/mama-ngo.jpg",
			phone: "+237677000003",
			address: "Mvog-Mbi, Yaounde",
			status: "APPROVED",
			isOpen: true,
			commissionPercent: 10,
			offersDelivery: true,
			offersPickup: true,
			minOrderFcfa: 1000,
			deliveryFeeFcfa: 1000,
			deliveryRadiusKm: 8,
		},
	});

	await prisma.restaurant.upsert({
		where: { id: restaurantIds.chezTino },
		update: {
			name: "Chez Tino Grill",
			category: "Grill",
			description: "Charcoal-grilled chicken and fish with spicy sides.",
			imageUrl: "https://images.example.com/restaurants/tino-grill.jpg",
			address: "Bonapriso, Douala",
			isOpen: false,
			offersDelivery: true,
			offersPickup: false,
			minOrderFcfa: 1500,
			deliveryFeeFcfa: 1500,
			deliveryRadiusKm: 5,
		},
		create: {
			id: restaurantIds.chezTino,
			ownerId: merchantIds.chezTino,
			name: "Chez Tino Grill",
			category: "Grill",
			description: "Charcoal-grilled chicken and fish with spicy sides.",
			imageUrl: "https://images.example.com/restaurants/tino-grill.jpg",
			phone: "+237677000004",
			address: "Bonapriso, Douala",
			status: "APPROVED",
			isOpen: false,
			commissionPercent: 12,
			offersDelivery: true,
			offersPickup: false,
			minOrderFcfa: 1500,
			deliveryFeeFcfa: 1500,
			deliveryRadiusKm: 5,
		},
	});

	const menuItems = [
		{
			id: menuItemIds.ndole,
			restaurantId: restaurantIds.mamaNgo,
			name: "Ndole with plantain",
			description: "Bitterleaf and groundnut stew with beef and fried plantain.",
			imageUrl: "https://images.example.com/menu/ndole.jpg",
			category: "Main dishes",
			priceFcfa: 2500,
		},
		{
			id: menuItemIds.pouletDg,
			restaurantId: restaurantIds.mamaNgo,
			name: "Poulet DG",
			description: "Chicken with fried plantain, carrots and green beans.",
			imageUrl: "https://images.example.com/menu/poulet-dg.jpg",
			category: "Main dishes",
			priceFcfa: 3500,
		},
		{
			id: menuItemIds.eru,
			restaurantId: restaurantIds.mamaNgo,
			name: "Eru and water fufu",
			description: "Eru leaves cooked with palm oil, served with water fufu.",
			imageUrl: "https://images.example.com/menu/eru.jpg",
			category: "Main dishes",
			priceFcfa: 2000,
			moderationStatus: "FLAGGED" as const,
			moderationNote: "A customer reported a missing price photo.",
		},
		{
			id: menuItemIds.beignets,
			restaurantId: restaurantIds.chezTino,
			name: "Beignets and beans",
			description: "Sweet fried dough balls with spicy bean stew.",
			imageUrl: "https://images.example.com/menu/beignets.jpg",
			category: "Breakfast",
			priceFcfa: 1000,
			isAvailable: false,
		},
	];

	for (const item of menuItems) {
		await prisma.menuItem.upsert({
			where: { id: item.id },
			update: {
				name: item.name,
				description: item.description,
				imageUrl: item.imageUrl,
				category: item.category,
				priceFcfa: item.priceFcfa,
			},
			create: item,
		});
	}

	// Option groups let the customer app show required choices and add-on prices.
	await prisma.menuItemOptionGroup.createMany({
		skipDuplicates: true,
		data: [
			{
				id: optionGroupIds.ndolePortion,
				menuItemId: menuItemIds.ndole,
				name: "Portion",
				required: true,
				minSelect: 1,
				maxSelect: 1,
			},
			{
				id: optionGroupIds.ndoleSpice,
				menuItemId: menuItemIds.ndole,
				name: "Spice level",
				required: false,
				minSelect: 0,
				maxSelect: 1,
			},
			{
				id: optionGroupIds.pouletSide,
				menuItemId: menuItemIds.pouletDg,
				name: "Side",
				required: true,
				minSelect: 1,
				maxSelect: 1,
			},
		],
	});

	await prisma.menuItemOption.createMany({
		skipDuplicates: true,
		data: [
			{
				id: optionIds.ndoleRegular,
				groupId: optionGroupIds.ndolePortion,
				name: "Regular",
				priceDeltaFcfa: 0,
			},
			{
				id: optionIds.ndoleLarge,
				groupId: optionGroupIds.ndolePortion,
				name: "Large",
				priceDeltaFcfa: 500,
			},
			{
				id: optionIds.ndoleMild,
				groupId: optionGroupIds.ndoleSpice,
				name: "Mild",
				priceDeltaFcfa: 0,
			},
			{
				id: optionIds.ndoleHot,
				groupId: optionGroupIds.ndoleSpice,
				name: "Hot",
				priceDeltaFcfa: 0,
			},
			{
				id: optionIds.pouletPlantain,
				groupId: optionGroupIds.pouletSide,
				name: "Extra plantain",
				priceDeltaFcfa: 300,
			},
			{
				id: optionIds.pouletFries,
				groupId: optionGroupIds.pouletSide,
				name: "Fries",
				priceDeltaFcfa: 500,
			},
		],
	});

	await prisma.moderationReport.createMany({
		skipDuplicates: true,
		data: [
			{
				id: "14000000-0000-4000-8000-000000000001",
				targetType: "MENU_ITEM",
				targetId: menuItemIds.eru,
				reason: "The photo does not match the dish.",
				status: "OPEN",
			},
		],
	});
}

// Creates orders in different states with payments so dashboards have numbers.
// Totals must match subtotal + fees because the database checks it.
async function seedOrders() {
	await prisma.order.createMany({
		skipDuplicates: true,
		data: [
			{
				id: orderIds.completed,
				reference: "RST-DEMO-0001",
				customerId: customerIds.alice,
				restaurantId: restaurantIds.mamaNgo,
				riderId: riderIds.paul,
				status: "COMPLETED",
				fulfilmentMethod: "DELIVERY",
				subtotalFcfa: 5000,
				deliveryFeeFcfa: 1000,
				totalFcfa: 6000,
				paymentMethod: "ONLINE",
				customerNote: "Please call when you reach the junction.",
				addressSnapshot: JSON.stringify({
					label: "Home",
					recipientName: "Alice Mbarga",
					phone: "+237677000001",
					street: "Molyko, near the university gate",
					city: "Buea",
					landmarkNote: "Opposite the blue pharmacy.",
				}),
				version: 2,
				placedAt: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000),
				completedAt: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000 + 45 * 60 * 1000),
			},
			{
				id: orderIds.inDelivery,
				reference: "RST-DEMO-0002",
				customerId: customerIds.bob,
				restaurantId: restaurantIds.mamaNgo,
				riderId: riderIds.paul,
				status: "OUT_FOR_DELIVERY",
				fulfilmentMethod: "DELIVERY",
				subtotalFcfa: 2500,
				deliveryFeeFcfa: 1000,
				totalFcfa: 3500,
				paymentMethod: "ONLINE",
				addressSnapshot: JSON.stringify({
					label: "Home",
					recipientName: "Bob Nkeng",
					phone: "+237677000002",
					street: "Bomaka, main road",
					city: "Buea",
					landmarkNote: "Next to the yellow container shop.",
				}),
				version: 2,
				placedAt: new Date(Date.now() - 40 * 60 * 1000),
			},
			{
				id: orderIds.placed,
				reference: "RST-DEMO-0003",
				customerId: customerIds.alice,
				restaurantId: restaurantIds.chezTino,
				status: "PLACED",
				fulfilmentMethod: "PICKUP",
				subtotalFcfa: 1000,
				deliveryFeeFcfa: 0,
				totalFcfa: 1000,
				paymentMethod: "ONLINE",
				version: 1,
				placedAt: new Date(Date.now() - 10 * 60 * 1000),
			},
		],
	});

	await prisma.orderEvent.createMany({
		skipDuplicates: true,
		data: [
			{
				id: "15000000-0000-4000-8000-000000000001",
				orderId: orderIds.completed,
				version: 1,
				status: "PLACED",
			},
			{
				id: "15000000-0000-4000-8000-000000000002",
				orderId: orderIds.completed,
				version: 2,
				status: "COMPLETED",
			},
			{
				id: "15000000-0000-4000-8000-000000000003",
				orderId: orderIds.inDelivery,
				version: 1,
				status: "PLACED",
			},
			{
				id: "15000000-0000-4000-8000-000000000004",
				orderId: orderIds.inDelivery,
				version: 2,
				status: "OUT_FOR_DELIVERY",
			},
			{
				id: "15000000-0000-4000-8000-000000000005",
				orderId: orderIds.placed,
				version: 1,
				status: "PLACED",
			},
		],
	});

	// Item names and prices are snapshots so history does not change with the menu.
	await prisma.orderItem.createMany({
		skipDuplicates: true,
		data: [
			{
				id: orderItemIds.completedNdole,
				orderId: orderIds.completed,
				menuItemId: menuItemIds.ndole,
				name: "Ndole with plantain",
				unitPriceFcfa: 2500,
				quantity: 2,
				optionsSnapshot: JSON.stringify([
					{ name: "Large", priceDeltaFcfa: 0, group: "Portion" },
				]),
				lineTotalFcfa: 5000,
			},
			{
				id: orderItemIds.inDeliveryNdole,
				orderId: orderIds.inDelivery,
				menuItemId: menuItemIds.ndole,
				name: "Ndole with plantain",
				unitPriceFcfa: 2500,
				quantity: 1,
				lineTotalFcfa: 2500,
			},
			{
				id: orderItemIds.placedBeignets,
				orderId: orderIds.placed,
				menuItemId: menuItemIds.beignets,
				name: "Beignets and beans",
				unitPriceFcfa: 1000,
				quantity: 1,
				lineTotalFcfa: 1000,
			},
		],
	});

	// Every demo order was paid online so the payment screens have data.
	await prisma.payment.createMany({
		skipDuplicates: true,
		data: [
			{
				id: "16000000-0000-4000-8000-000000000001",
				orderId: orderIds.completed,
				state: "SUCCEEDED",
				amountFcfa: 6000,
				provider: "MOCK",
				providerRef: "MOCK-0001",
			},
			{
				id: "16000000-0000-4000-8000-000000000002",
				orderId: orderIds.inDelivery,
				state: "SUCCEEDED",
				amountFcfa: 3500,
				provider: "MOCK",
				providerRef: "MOCK-0002",
			},
			{
				id: "16000000-0000-4000-8000-000000000003",
				orderId: orderIds.placed,
				state: "SUCCEEDED",
				amountFcfa: 1000,
				provider: "MOCK",
				providerRef: "MOCK-0003",
			},
		],
	});
}

// Creates saved addresses, a review, favourites, notifications and a support
// ticket so the customer app has realistic content.
async function seedCustomerData() {
	await prisma.address.createMany({
		skipDuplicates: true,
		data: [
			{
				id: addressIds.aliceHome,
				userId: customerIds.alice,
				label: "Home",
				recipientName: "Alice Mbarga",
				phone: "+237677000001",
				street: "Molyko, near the university gate",
				city: "Buea",
				landmarkNote: "Opposite the blue pharmacy.",
				isDefault: true,
			},
			{
				id: addressIds.aliceWork,
				userId: customerIds.alice,
				label: "Work",
				recipientName: "Alice Mbarga",
				phone: "+237677000001",
				street: "Mile 17, finance building",
				city: "Buea",
				landmarkNote: "Behind the orange bank.",
			},
			{
				id: addressIds.bobHome,
				userId: customerIds.bob,
				label: "Home",
				recipientName: "Bob Nkeng",
				phone: "+237677000002",
				street: "Bomaka, main road",
				city: "Buea",
				landmarkNote: "Next to the yellow container shop.",
				isDefault: true,
			},
		],
	});

	await prisma.review.createMany({
		skipDuplicates: true,
		data: [
			{
				id: "1f000000-0000-4000-8000-000000000001",
				orderId: orderIds.completed,
				customerId: customerIds.alice,
				restaurantId: restaurantIds.mamaNgo,
				rating: 5,
				comment: "The ndole was rich and the delivery was fast.",
			},
		],
	});

	await prisma.favourite.createMany({
		skipDuplicates: true,
		data: [
			{
				id: favouriteIds.aliceRestaurant,
				customerId: customerIds.alice,
				restaurantId: restaurantIds.mamaNgo,
			},
			{
				id: favouriteIds.aliceItem,
				customerId: customerIds.alice,
				menuItemId: menuItemIds.pouletDg,
			},
			{
				id: favouriteIds.bobRestaurant,
				customerId: customerIds.bob,
				restaurantId: restaurantIds.chezTino,
			},
		],
	});

	await prisma.notification.createMany({
		skipDuplicates: true,
		data: [
			{
				id: notificationIds.aliceOrder,
				userId: customerIds.alice,
				type: "ORDER",
				title: "Order completed",
				body: "Your order RST-DEMO-0001 was completed. Enjoy your meal!",
				orderId: orderIds.completed,
				readAt: new Date(),
			},
			{
				id: notificationIds.alicePayment,
				userId: customerIds.alice,
				type: "PAYMENT",
				title: "Payment confirmed",
				body: "Your payment for RST-DEMO-0003 was confirmed.",
				orderId: orderIds.placed,
			},
			{
				id: notificationIds.bobOrder,
				userId: customerIds.bob,
				type: "ORDER_STATUS",
				title: "On the way",
				body: "Your order RST-DEMO-0002 is out for delivery.",
				orderId: orderIds.inDelivery,
			},
		],
	});

	await prisma.supportTicket.createMany({
		skipDuplicates: true,
		data: [
			{
				id: supportTicketId,
				customerId: customerIds.alice,
				orderId: orderIds.completed,
				category: "ORDER",
				subject: "Missing drink in my order",
				message: "The order arrived without the drink I paid for. Please check.",
				status: "RESOLVED",
			},
		],
	});
}

// Creates one wallet per demo user with a matching ledger entry.
async function seedWallets() {
	await prisma.wallet.createMany({
		skipDuplicates: true,
		data: [
			{ id: walletIds.alice, userId: customerIds.alice, balanceFcfa: 5000 },
			{ id: walletIds.bob, userId: customerIds.bob, balanceFcfa: 0 },
			{ id: walletIds.mamaNgo, userId: merchantIds.mamaNgo, balanceFcfa: 5400 },
			{ id: walletIds.chezTino, userId: merchantIds.chezTino, balanceFcfa: 0 },
			{ id: walletIds.paul, userId: riderIds.paul, balanceFcfa: 1200 },
			{ id: walletIds.eric, userId: riderIds.eric, balanceFcfa: 0 },
		],
	});

	await prisma.walletLedgerEntry.createMany({
		skipDuplicates: true,
		data: [
			{
				id: "17000000-0000-4000-8000-000000000001",
				walletId: walletIds.alice,
				amountFcfa: 5000,
				reason: "Top-up",
				reference: "RST-DEMO-0001",
			},
			{
				id: "17000000-0000-4000-8000-000000000002",
				walletId: walletIds.mamaNgo,
				amountFcfa: 5400,
				reason: "Order payout",
				reference: "RST-DEMO-0001",
			},
			{
				id: "17000000-0000-4000-8000-000000000003",
				walletId: walletIds.paul,
				amountFcfa: 1200,
				reason: "Delivery payout",
				reference: "RST-DEMO-0001",
			},
		],
	});
}

// Creates the platform settings the admin settings screen edits.
async function seedSettings() {
	await prisma.platformSetting.createMany({
		skipDuplicates: true,
		data: [
			{ key: "delivery_fee_fcfa", value: "1000" },
			{ key: "default_commission_percent", value: "10" },
			{ key: "min_order_fcfa", value: "1000" },
			{ key: "support_phone", value: "+237677000000" },
			{ key: "support_email", value: "support@resto.cm" },
			{ key: "support_hours", value: "Every day, 08:00 - 21:00" },
			{ key: "platform_name", value: "Resto" },
		],
	});
}

// Runs every seed step in order.
async function main() {
	console.log("Seeding the database...");

	await seedAdmins();
	await seedPeople();
	await seedApplications();
	await seedCatalog();
	await seedOrders();
	await seedCustomerData();
	await seedWallets();
	await seedSettings();

	console.log("Seed finished.");
	console.log(`Super admin: ${process.env.ADMIN_EMAIL ?? "admin@resto.local"} / ${ADMIN_PASSWORD}`);
	console.log(`Demo users:  alice@example.com / ${DEMO_PASSWORD}`);
}

main()
	.catch((error) => {
		console.error("Seed failed:", error);
		process.exitCode = 1;
	})
	.finally(async () => {
		await prisma.$disconnect();
	});
