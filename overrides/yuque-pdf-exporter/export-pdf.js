import puppeteer from 'puppeteer';
import fs from 'fs';
import path from 'path';
import { autoLogin } from './src/login.js';
import { getAllBooks, getBookByUrl } from './src/toc.js';
import { exportPDFFiles, exportSingleDocPDF } from './src/export-pdf.js';

let color = {
    byNum: (mess, fgNum) => {
        mess = mess || '';
        fgNum = fgNum === undefined ? 31 : fgNum;
        return '\u001b[' + fgNum + 'm' + mess + '\u001b[39m';
    },
    green: (mess) => color.byNum(mess, 32),
};

function parseHeadlessValue(value) {
    if (value === undefined || value === null || value === '') {
        return true;
    }
    if (value === 'new') {
        return 'new';
    }
    return value !== 'false';
}

async function run() {
    if (!process.env.EXPORT_PATH) {
        const outputDir = path.join(process.cwd(), 'output');
        if (!fs.existsSync(outputDir)) {
            fs.mkdirSync(outputDir, { recursive: true });
        }
        process.env.EXPORT_PATH = outputDir;
        console.log(`The environment variable EXPORT_PATH is not set, so the default ${outputDir} is used as the export path.`);
    }

    const launchOptions = {
        headless: parseHeadlessValue(process.env.PUPPETEER_HEADLESS),
    };

    if (process.env.PUPPETEER_EXECUTABLE_PATH) {
        launchOptions.executablePath = process.env.PUPPETEER_EXECUTABLE_PATH;
    }

    if (process.env.PUPPETEER_NO_SANDBOX === 'true') {
        launchOptions.args = ['--no-sandbox', '--disable-setuid-sandbox'];
    }

    const browser = await puppeteer.launch(launchOptions);
    const page = await browser.newPage();
    const timeout = Number(process.env.PUPPETEER_TIMEOUT_MS || 120000);
    page.setDefaultNavigationTimeout(timeout);
    page.setDefaultTimeout(timeout);

    await autoLogin(page);
    console.log(color.green('Login successfully!'));
    console.log();

    if (process.env.TARGET_DOC_URL && process.env.TARGET_DOC_URL.trim()) {
        console.log(`Export single doc URL: ${process.env.TARGET_DOC_URL}`);
        const fileName = process.env.TARGET_DOC_FILENAME || '';
        await exportSingleDocPDF(page, process.env.TARGET_DOC_URL, process.env.EXPORT_PATH, fileName);
        await browser.close();
        return;
    }

    console.log('Get book stacks ...');
    let books;
    if (process.env.TARGET_BOOK_URL && process.env.TARGET_BOOK_URL.trim()) {
        console.log(`Use target book URL: ${process.env.TARGET_BOOK_URL}`);
        const singleBook = await getBookByUrl(page, process.env.TARGET_BOOK_URL);
        books = [singleBook];
    } else {
        books = await getAllBooks(page);
    }

    console.log('Start export all books ...');
    await exportPDFFiles(page, books);

    await browser.close();
}

run();
