import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";

const baseUrl = (process.argv[2] ?? "https://vinhquang.chungg02.workers.dev").replace(/\/$/, "");
const chromePath = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const profilePath = resolve(process.cwd(), ".cache/chrome-leader-review");
const debugPort = 9337;

if (!profilePath.startsWith(resolve(process.cwd()))) throw new Error("Chrome profile must stay inside the workspace");
mkdirSync(profilePath, { recursive: true });

const chrome = spawn(chromePath, [
	"--headless=new",
	`--remote-debugging-port=${debugPort}`,
	`--user-data-dir=${profilePath}`,
	"--disable-gpu",
	"--disable-background-networking",
	"--no-first-run",
	"--no-default-browser-check",
	"about:blank",
], { stdio: "ignore", windowsHide: true });

const delay = (milliseconds) => new Promise((resolveDelay) => setTimeout(resolveDelay, milliseconds));
async function waitForJson(url, attempts = 50) {
	for (let attempt = 0; attempt < attempts; attempt += 1) {
		try {
			const response = await fetch(url);
			if (response.ok) return response.json();
		} catch {}
		await delay(200);
	}
	throw new Error(`Chrome DevTools did not become ready at ${url}`);
}

let socket;
let commandId = 0;
const pending = new Map();
const eventWaiters = new Map();
const runtimeErrors = [];

function send(method, params = {}) {
	const id = ++commandId;
	return new Promise((resolveCommand, rejectCommand) => {
		pending.set(id, { resolve: resolveCommand, reject: rejectCommand });
		socket.send(JSON.stringify({ id, method, params }));
	});
}

function waitForEvent(method, timeout = 15_000) {
	return new Promise((resolveEvent, rejectEvent) => {
		const timer = setTimeout(() => rejectEvent(new Error(`Timed out waiting for ${method}`)), timeout);
		const list = eventWaiters.get(method) ?? [];
		list.push((params) => {
			clearTimeout(timer);
			resolveEvent(params);
		});
		eventWaiters.set(method, list);
	});
}

async function navigate(path) {
	const loaded = waitForEvent("Page.loadEventFired");
	await send("Page.navigate", { url: `${baseUrl}${path}` });
	await loaded;
	await delay(900);
}

async function evaluate(expression) {
	const response = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
	if (response.exceptionDetails) throw new Error(response.exceptionDetails.text ?? "Browser evaluation failed");
	return response.result?.value;
}

function assert(condition, message) {
	if (!condition) throw new Error(message);
}

try {
	const pages = await waitForJson(`http://127.0.0.1:${debugPort}/json`);
	const page = pages.find((candidate) => candidate.type === "page");
	if (!page?.webSocketDebuggerUrl) throw new Error("No Chrome page target was available");

	socket = new WebSocket(page.webSocketDebuggerUrl);
	await new Promise((resolveSocket, rejectSocket) => {
		socket.addEventListener("open", resolveSocket, { once: true });
		socket.addEventListener("error", rejectSocket, { once: true });
	});
	socket.addEventListener("message", (event) => {
		const message = JSON.parse(event.data);
		if (message.id) {
			const handler = pending.get(message.id);
			if (!handler) return;
			pending.delete(message.id);
			if (message.error) handler.reject(new Error(`${message.error.code}: ${message.error.message}`));
			else handler.resolve(message.result ?? {});
			return;
		}
		if (message.method === "Runtime.exceptionThrown") runtimeErrors.push(message.params?.exceptionDetails?.text ?? "Runtime exception");
		const waiters = eventWaiters.get(message.method);
		const waiter = waiters?.shift();
		if (waiter) waiter(message.params);
	});

	await send("Page.enable");
	await send("Runtime.enable");
	await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });

	await navigate("/");
	const home = await evaluate(`(async () => {
		const text = (selector) => [...document.querySelectorAll(selector)].map((node) => node.textContent.trim()).filter(Boolean);
		const submenu = document.querySelector('[data-mobile-submenu]');
		const submenuInitiallyHidden = Boolean(submenu?.hidden);
		document.querySelector('[data-menu-toggle]')?.click();
		await new Promise((resolve) => setTimeout(resolve, 50));
		const menuOpened = document.querySelector('.site-header')?.dataset.menuOpen === 'true';
		const submenuHiddenAfterMenuOpen = Boolean(submenu?.hidden);
		document.querySelector('[data-mobile-submenu-toggle]')?.click();
		await new Promise((resolve) => setTimeout(resolve, 50));
		const submenuExpanded = submenu?.hidden === false;
		const mobileServiceChildren = submenu ? submenu.querySelectorAll('.mobile-child').length : 0;
		document.querySelector('[data-menu-close]')?.click();
		const journey = document.querySelector('[data-journey]');
		const progressBefore = journey ? getComputedStyle(journey).getPropertyValue('--journey-progress').trim() : '';
		if (journey) {
			journey.scrollIntoView({ block: 'center' });
			window.dispatchEvent(new Event('scroll'));
		}
		await new Promise((resolve) => setTimeout(resolve, 300));
		const progressAfter = journey ? getComputedStyle(journey).getPropertyValue('--journey-progress').trim() : '';
		return {
			title: document.title,
			faviconHref: document.querySelector('link[rel~="icon"]')?.href ?? '',
			desktopNavigation: text('.desktop-nav > .desktop-nav__item > .desktop-nav__link'),
			desktopServiceChildren: text('.desktop-nav__children a'),
			serviceCards: text('.home-services .service-card h3, .service-grid .service-card h3'),
			footerLinks: text('.footer-company a'),
			submenuInitiallyHidden,
			menuOpened,
			submenuHiddenAfterMenuOpen,
			submenuExpanded,
			mobileServiceChildren,
			progressBefore,
			progressAfter,
			hasConfiguredAddress: document.body.innerText.includes('805 Đường Giải Phóng'),
			hasConfiguredHotline: document.body.innerText.includes('0912.255.656'),
			hasBusinessCopy: /kinh doanh ô tô|buôn bán ô tô/i.test(document.body.innerText),
		};
	})()`);

	assert(home.title.includes("Vinh Quang"), "Homepage title is missing Vinh Quang");
	assert(Boolean(home.faviconHref), "Managed site logo is not connected to the favicon");
	assert(home.desktopNavigation.some((label) => label.includes("Dịch vụ")), "CMS primary menu is missing Dịch vụ");
	assert(home.desktopServiceChildren.length === 6, `Expected 6 desktop service children, found ${home.desktopServiceChildren.length}`);
	assert(home.serviceCards.length === 6, `Expected 6 homepage service cards, found ${home.serviceCards.length}`);
	assert(home.footerLinks.length === 9, `Expected 9 footer links, found ${home.footerLinks.length}`);
	assert(home.submenuInitiallyHidden && home.submenuHiddenAfterMenuOpen, "Mobile service submenu must remain collapsed until its toggle is clicked");
	assert(home.menuOpened && home.submenuExpanded && home.mobileServiceChildren === 6, "Mobile service submenu did not expand to 6 items");
	assert(home.progressBefore !== home.progressAfter, `Journey car progress did not change (${home.progressBefore} -> ${home.progressAfter})`);
	assert(home.hasConfiguredAddress && home.hasConfiguredHotline, "Centralized address/hotline is not rendered in the shell");
	assert(!home.hasBusinessCopy, "Disallowed car-sales/business wording is still visible on the homepage");

	await navigate("/pages/dich-vu");
	const services = await evaluate(`({
		title: document.title,
		cards: [...document.querySelectorAll('.service-grid .service-card h3')].map((node) => node.textContent.trim()),
		statusText: document.body.innerText.slice(0, 300),
	})`);
	assert(services.cards.length === 6, `Expected 6 service archive cards, found ${services.cards.length}`);

	await navigate("/products/loc-dau-nhot-o-to");
	const product = await evaluate(`({
		title: document.title,
		meta: [...document.querySelectorAll('.product-meta__item')].map((node) => node.textContent.replace(/\\s+/g, ' ').trim()),
		body: document.body.innerText,
	})`);
	for (const required of ["Mitsubishi", "Nhật Bản, Thái Lan", "Mirage", "Vui lòng liên hệ", "0912.255.656"]) {
		assert(product.body.includes(required), `Product detail is missing structured value: ${required}`);
	}

	assert(runtimeErrors.length === 0, `Browser runtime exceptions: ${runtimeErrors.join(" | ")}`);
	console.log(JSON.stringify({ baseUrl, home, services, product: { title: product.title, meta: product.meta }, runtimeErrors }, null, 2));
} finally {
	try { socket?.close(); } catch {}
	chrome.kill();
}
