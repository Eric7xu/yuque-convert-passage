import fs from 'fs';
import { Readable } from 'stream';
import { type } from './const.js';
import jsonstream from 'jsonstream';

class BookPage {
    constructor(id, uuid, name, url, type, parent_uuid, child_uuid, sibling_uuid) {
        this.id = id;
        this.uuid = uuid;
        this.name = name;
        this.url = url;
        this.type = type;
        this.parent_uuid = parent_uuid;
        this.child_uuid = child_uuid;
        this.sibling_uuid = sibling_uuid;
    }
}


class Book {
    root
    user_url
    constructor(id, name, slug) {
      this.id = id;
      this.name = name;
      this.slug = slug
    }
}

export async function getAllBooks(page) {
    const books = [];
    const response = await page.goto('https://www.yuque.com/api/mine/book_stacks', { waitUntil: 'networkidle0' });
    const data = await response.text();
    const parser = jsonstream.parse('data.*');
    
    const bookData = await new Promise((resolve) => {
        const parsedBooks = [];
        parser.on('data', (object) => {
            parsedBooks.push(object);
        });
        parser.on('end', () => {
            resolve(parsedBooks);
        });
        parser.end(data);
    });

    for (const object of bookData) {
        for (let i = 0; i < object.books.length; i++) {
            const book = new Book(object.books[i].id, delNonStdChars(object.books[i].name), object.books[i].slug);
            book.root = await getBookDetail(page, book);
            book.user_url = object.books[i].user.login
            books.push(book);
        }
    }

    console.log(`Books count is: ${books.length}`);
    return books;
}

export async function getBookByUrl(page, bookUrl) {
    const { owner, slug } = parseBookUrl(bookUrl);
    const apiUrl = `https://www.yuque.com/api/books/${owner}/${slug}`;
    const response = await page.goto(apiUrl, { waitUntil: 'networkidle0' });
    const rawText = await response.text();

    let rawBook = null;
    try {
        const payload = JSON.parse(rawText);
        if (payload && payload.data && payload.data.id) {
            rawBook = payload.data;
        }
    } catch (err) {
        // Fallback below.
    }

    if (!rawBook) {
        rawBook = await getBookMetaFromPage(page, owner, slug);
    }

    if (!rawBook || !rawBook.id) {
        throw new Error(`Cannot access book: ${owner}/${slug}. Check URL and permission.`);
    }

    const book = new Book(rawBook.id, delNonStdChars(rawBook.name || slug), rawBook.slug || slug);
    book.user_url = (rawBook.user && rawBook.user.login) ? rawBook.user.login : owner;
    book.root = await getBookDetail(page, book);

    console.log('Books count is: 1');
    return book;
}

// async function getBookDetail(page, book) {
//     const url = 'https://www.yuque.com/api/catalog_nodes?book_id=' + book.id;
//     const response = await page.goto(url, { waitUntil: 'networkidle0' });
//     const data = await response.text();
//     const parser = jsonstream.parse('data.*');

//     const bookData = await new Promise((resolve) => {
//         var uuidMap = new Map();
//         let firstSubItem;

//         parser.on('data', (object) => {
//             if (firstSubItem === undefined && object.parent_uuid === "") {
//                 firstSubItem = object;
//             }
//             const bookPage = new BookPage(object.id, object.uuid, delNonStdChars(object.title),
//                 object.url, object.type, object.parent_uuid, object.child_uuid, object.sibling_uuid);
//             uuidMap.set(object.uuid, bookPage);
//         });

//         parser.on('end', () => {
//             resolve({ firstSubItem, uuidMap });
//         });
//         parser.end(data);
//     });

//     const { firstSubItem, uuidMap } = bookData;
//     const root = { name: delNonStdChars(book.name), type: type.Book, object: book };
//     if (firstSubItem) {
//         buildDirectoryTree(uuidMap, firstSubItem.uuid, root);
//         printDirectoryTree(root);
//     }

//     return root;
// }

async function getBookDetail(page, book) {
    return new Promise(async (resolve, reject) => {
        var uuidMap = new Map();
        let fristSubItem;
        var url = 'https://www.yuque.com/api/catalog_nodes?book_id=' + book.id;
        var response = await page.goto(url, { waitUntil: 'networkidle0' });
        var data = await response.text();
        var parser = jsonstream.parse('data.*');

        parser.on('data', (object) => {
            if (fristSubItem === undefined && object.parent_uuid === "") {
                fristSubItem = object;
            }
            const bookPage = new BookPage(object.id, object.uuid, delNonStdChars(object.title),
                object.url, object.type, object.parent_uuid, object.child_uuid, object.sibling_uuid);
            uuidMap.set(object.uuid, bookPage);
        });

        parser.on('end', () => {
            // 创建一个目录树的根节点
            const root = { name: delNonStdChars(book.name), type: type.Book, object: book };
            if (fristSubItem) {
                buildDirectoryTree(uuidMap, fristSubItem.uuid, root);
                printDirectoryTree(root);
            } 
            resolve(root); 
        
        });

        parser.end(data);
    });
}
  


function buildDirectoryTree(uuidMap, uuid, node) {
    const item = uuidMap.get(uuid);
    if (!item) return;

    // 在当前节点下创建子节点
    const childNode = { name: item.name, type: item.type, object: item };
    if (item.child_uuid) {
        if (item.type === type.Document) {
            childNode.type = type.TitleDoc;
        }
        buildDirectoryTree(uuidMap, item.child_uuid, childNode);
    }

    if (item.sibling_uuid) {
        buildDirectoryTree(uuidMap, item.sibling_uuid, node);
    }

    // 将子节点添加到当前节点
    if (!node.children) {
        node.children = [];
    }
    node.children.push(childNode);
}


// 打印目录树函数
export function printDirectoryTree(node, indent = 0) {
    const indentation = '  '.repeat(indent);
    if (node.type === type.Book) {
        console.log();
        console.log(indentation + node.name + "/" + node.object.slug);
    } else {
        console.log(indentation + node.name + "/" + node.object.url);
    }

    if (node.children) {
        node.children.forEach(childNode => {
            printDirectoryTree(childNode, indent + 1);
        });
    }
}

function delNonStdChars(str) {
    return str.replace(/\//g, "_").
        replace(/"/g, '_').
        replace(/:/g, '_').
        replace(/\?/g, '_').
        replace(/[\\/:\*\?"<>\|]/g, '').
        trim();
}

function parseBookUrl(bookUrl) {
    if (!bookUrl || !bookUrl.trim()) {
        throw new Error('TARGET_BOOK_URL is empty');
    }

    let normalized = bookUrl.trim();
    normalized = normalized.replace(/^https?:\/\/www\.yuque\.com\//, '');
    normalized = normalized.replace(/^www\.yuque\.com\//, '');
    normalized = normalized.split('?')[0].split('#')[0];

    const parts = normalized.split('/').filter(Boolean);
    if (parts.length < 2) {
        throw new Error(`Invalid TARGET_BOOK_URL: ${bookUrl}`);
    }

    return {
        owner: parts[0],
        slug: parts[1]
    };
}

async function getBookMetaFromPage(page, owner, slug) {
    const bookUrl = `https://www.yuque.com/${owner}/${slug}/`;
    await page.goto(bookUrl, { waitUntil: 'domcontentloaded' });

    const pageMeta = await page.evaluate(() => {
        const appData = window.appData || {};
        const book = appData.book || {};
        const group = appData.group || {};
        return {
            id: book.id || null,
            slug: book.slug || null,
            name: book.name || null,
            userLogin: group.login || null
        };
    });

    if (!pageMeta.id) {
        return null;
    }

    return {
        id: pageMeta.id,
        slug: pageMeta.slug || slug,
        name: pageMeta.name || slug,
        user: { login: pageMeta.userLogin || owner }
    };
}
