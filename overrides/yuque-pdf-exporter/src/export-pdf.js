import fs from 'fs';
import path from 'path';
import { type } from './const.js';

export async function exportPDFFiles(page, books) {
    const folderPath = process.env.EXPORT_PATH;
    console.log("Download folder path: " + folderPath);
    if (!fs.existsSync(folderPath)) {
        console.error(`Export path: ${folderPath} does not exist`);
        process.exit(1);
    }

    for (let i = 0; i < books.length; i++) {
        await exportMarkDownFileTree(page, folderPath, books[i], books[i].root);
        console.log();
    }

    console.log(`=====> Export successfully! Have a good day!`);
    console.log();
}

export async function exportSingleDocPDF(page, targetDocUrl, outputDir, outputFileName = '') {
    const parsed = parseTargetDocUrl(targetDocUrl);
    if (!fs.existsSync(outputDir)) {
        fs.mkdirSync(outputDir, { recursive: true });
    }

    const fallbackName = parsed.docSlug;
    const fileName = outputFileName && outputFileName.trim() ? outputFileName.trim() : fallbackName;
    await printToPDF(
        page,
        outputDir,
        `${parsed.owner}/${parsed.bookSlug}`,
        fileName,
        `${parsed.owner}/${parsed.bookSlug}/${parsed.docSlug}`
    );
}

async function exportMarkDownFileTree(page, folderPath, book, node) {
    switch (node.type) {
        case type.Book: 
        case type.Title: 
        case type.TitleDoc:
            folderPath = path.join(folderPath, node.name || book.name);
            if (!fs.existsSync(folderPath)) {
                fs.mkdirSync(folderPath);
            }
            break;
        case type.Document:
            await printToPDF(page, folderPath, book.name, node.name.replace(/\//g, '_'), book.user_url + '/' + book.slug + '/' + node.object.url);
            break;
    }

    if (node.children) {
        for (const childNode of node.children) {
            await exportMarkDownFileTree(page, folderPath, book, childNode);
        }
    }
}

async function printToPDF(page, folderPath, bookName, mdname, docUrl) {
    const url = `https://www.yuque.com/${docUrl}`;
    await gotoDocPage(page, url);
    await prepareCleanPrintLayout(page);
    
    const safeName = sanitizeFileName(mdname);
    const pdfPath = path.join(folderPath, `${safeName}.pdf`);
    console.log(`Saving PDF for ${bookName}/${mdname} at: ${pdfPath}`);
    
    await page.emulateMediaType('screen');
    await page.pdf({
        path: pdfPath,
        format: 'A4',
        printBackground: true,
        landscape: false,
    });
    console.log(`PDF saved successfully: ${pdfPath}`);
}

async function gotoDocPage(page, url, maxRetries = 3) {
    for (let i = 1; i <= maxRetries; i++) {
        await page.goto(url, { waitUntil: 'networkidle0', timeout: 120000 });
        await page.waitForTimeout(1200);

        const hasLostPage = await page.evaluate(() => {
            const text = document.body ? document.body.innerText : '';
            return document.title.includes('404') || text.includes('页面迷路了');
        });

        if (!hasLostPage) {
            return;
        }

        if (i < maxRetries) {
            console.log(`Document page not ready, retry ${i}/${maxRetries}: ${url}`);
            await page.waitForTimeout(1500);
            continue;
        }

        throw new Error(`Open document failed after ${maxRetries} retries: ${url}`);
    }
}

async function cleanupFloatingOverlays(page) {
    await prepareCleanPrintLayout(page);
}

async function prepareCleanPrintLayout(page) {
    await page.evaluate(() => {
        const contentRoot =
            document.querySelector('.ne-viewer-body') ||
            document.querySelector('article#content') ||
            document.querySelector('article.article-content') ||
            document.querySelector('.yuque-doc-content');

        if (!contentRoot) {
            return;
        }

        const printRoot = document.createElement('div');
        printRoot.id = 'yuque-print-root';
        printRoot.className = 'ne-viewer lakex-yuque-theme-light ne-typography-classic';

        const titleText = (document.querySelector('h1')?.textContent || document.title || '').trim();
        if (titleText) {
            const title = document.createElement('h1');
            title.className = 'yuque-print-title';
            title.textContent = titleText;
            printRoot.appendChild(title);
        }

        const clonedContent = contentRoot.cloneNode(true);
        printRoot.appendChild(clonedContent);

        // Fix lazy-loaded images to avoid blank image blocks in PDF.
        printRoot.querySelectorAll('img').forEach((img) => {
            const lazySrc =
                img.getAttribute('data-src') ||
                img.getAttribute('data-original') ||
                img.getAttribute('data-lazy-src');
            const currentSrc = img.getAttribute('src') || '';
            if (lazySrc && (!currentSrc || currentSrc.startsWith('data:'))) {
                img.setAttribute('src', lazySrc);
            }
        });

        // Remove obvious non-content widgets if they are present in cloned subtree.
        const removeSelectors = [
            '#doc-reader-comment',
            '#comment-floor-container',
            '[id*=\"comment\"]',
            '.ne-viewer-header',
            '.ne-ui-exit-max-view-btn',
            '.default-back-top',
            '.larkui-tooltip',
            '[class*=\"comment\"]',
            '[class*=\"toolbar\"]',
            '[class*=\"CornerBubble\"]',
            '[class*=\"wordCount\"]',
            '[class*=\"sidePanel\"]',
            '[class*=\"aside\"]'
        ];
        removeSelectors.forEach((selector) => {
            printRoot.querySelectorAll(selector).forEach((el) => el.remove());
        });

        // Some pages include tiny action links such as "返回文档"; remove those.
        printRoot.querySelectorAll('a, button, span, div').forEach((el) => {
            const text = (el.textContent || '').trim();
            if (!text) return;
            if ((text === '返回文档' || text.startsWith('全部评论')) && text.length <= 20) {
                el.remove();
            }
        });

        document.body.innerHTML = '';
        document.body.appendChild(printRoot);

        const styleId = 'yuque-print-style';
        const oldStyle = document.getElementById(styleId);
        if (oldStyle) oldStyle.remove();

        const style = document.createElement('style');
        style.id = styleId;
        style.textContent = `
            @page { size: A4; margin: 14mm 12mm; }
            html, body {
                margin: 0 !important;
                padding: 0 !important;
                background: #fff !important;
                overflow: visible !important;
            }
            #yuque-print-root {
                width: 100%;
                max-width: 100%;
                margin: 0 auto;
                padding: 0;
            }
            #yuque-print-root .yuque-print-title {
                margin: 0 0 18px 0;
                font-size: 28px;
                line-height: 1.35;
                font-weight: 700;
            }
            #yuque-print-root a {
                color: inherit !important;
                text-decoration: none !important;
            }
            #yuque-print-root * {
                box-shadow: none !important;
            }
        `;
        document.head.appendChild(style);
    });

    await page.waitForTimeout(500);
    await page.evaluate(async () => {
        const images = Array.from(document.images || []);
        await Promise.all(
            images.map((img) => {
                if (img.complete) return Promise.resolve();
                return new Promise((resolve) => {
                    const done = () => resolve();
                    img.addEventListener('load', done, { once: true });
                    img.addEventListener('error', done, { once: true });
                    setTimeout(done, 4000);
                });
            })
        );
    });
}

function parseTargetDocUrl(targetDocUrl) {
    if (!targetDocUrl || !targetDocUrl.trim()) {
        throw new Error('TARGET_DOC_URL is empty');
    }

    let normalized = targetDocUrl.trim();
    normalized = normalized.replace(/^https?:\/\/www\.yuque\.com\//, '');
    normalized = normalized.replace(/^www\.yuque\.com\//, '');
    normalized = normalized.split('?')[0].split('#')[0];

    const parts = normalized.split('/').filter(Boolean);
    if (parts.length < 3) {
        throw new Error(`TARGET_DOC_URL is invalid: ${targetDocUrl}`);
    }

    return {
        owner: parts[0],
        bookSlug: parts[1],
        docSlug: parts[2]
    };
}

function sanitizeFileName(name) {
    if (!name || !name.trim()) {
        return 'document';
    }
    return name
        .replace(/[\\/:\*\?"<>\|]/g, '_')
        .replace(/\s+/g, ' ')
        .trim();
}
