import fs from 'fs';

const DEFAULT_LOGIN_TIMEOUT_MS = Number(process.env.LOGIN_TIMEOUT_MS || 120000);

export async function autoLogin(page) {
    const cookieFile = './cookies.json';
    let cookies = [];
    if (fs.existsSync(cookieFile)) {
        const cookiesString = fs.readFileSync(cookieFile, 'utf8');
        cookies = JSON.parse(cookiesString);
    }

    if (cookies.length > 0) {
      console.log('Login use cookies...');
      await page.setCookie(...cookies);
      await page.goto('https://www.yuque.com/dashboard', {
        waitUntil: 'domcontentloaded',
        timeout: DEFAULT_LOGIN_TIMEOUT_MS,
      });
      return;
    }

    console.log('Login use user + password...');
    if (!process.env.USER) {
      console.log('no cookie so use env var: USER required');
      process.exit(1);
    }

    if (!process.env.PASSWORD) {
      console.log('no cookie so use env var: PASSWORD required');
      process.exit(1);
    }

    await page.goto('https://www.yuque.com/login', {
      waitUntil: 'domcontentloaded',
      timeout: DEFAULT_LOGIN_TIMEOUT_MS,
    });

    await ensurePasswordMode(page, DEFAULT_LOGIN_TIMEOUT_MS);
    await page.waitForSelector('input[data-testid=prefix-phone-input]', {
      timeout: DEFAULT_LOGIN_TIMEOUT_MS,
    });
    await page.waitForSelector('input[data-testid=loginPasswordInput]', {
      timeout: DEFAULT_LOGIN_TIMEOUT_MS,
    });

    await page.type('input[data-testid=prefix-phone-input]', process.env.USER, { delay: 20 });
    await page.type('input[data-testid=loginPasswordInput]', process.env.PASSWORD, { delay: 20 });

    await scrollCaptchaIfPresent(page);

    const protocolCheckbox = await page.$('input[data-testid=protocolCheckBox]');
    if (protocolCheckbox) {
      await protocolCheckbox.click();
    }

    const loginBtn = await page.$('button[data-testid=btnLogin]');
    if (!loginBtn) {
      throw new Error('Login button not found. Yuque page structure may have changed.');
    }
    await loginBtn.click();

    const loginSuccess = await waitLoginResult(page, DEFAULT_LOGIN_TIMEOUT_MS);
    if (!loginSuccess) {
      await saveDebugScreenshot(page, 'login-failed.png');
      throw new Error(`Login did not complete in ${DEFAULT_LOGIN_TIMEOUT_MS}ms. Current URL: ${page.url()}`);
    }

    cookies = await page.cookies();
    fs.writeFileSync(cookieFile, JSON.stringify(cookies, null, 2));
    console.log('Save cookie to cookies.json');
}

async function scrollCaptchaIfPresent(page) {
  const slider = await page.$('span[id$="_n1z"]');
  if (!slider) {
    return;
  }

  const sliderBox = await slider.boundingBox();
  if (!sliderBox) {
    return;
  }

  const end = await page.waitForSelector('.nc-lang-cnt', { timeout: 5000 }).catch(() => null);
  if (!end) {
    return;
  }

  const endBox = await end.boundingBox();
  if (!endBox) {
    return;
  }

  await page.mouse.move(sliderBox.x, endBox.y);
  await page.mouse.down();
  for (let i = 0; i < endBox.width; i++) {
      await page.mouse.move(sliderBox.x + i, endBox.y);
  }
  await page.mouse.up();
}

async function ensurePasswordMode(page, timeoutMs) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const hasPasswordInput = await page.$('input[data-testid=loginPasswordInput]');
    if (hasPasswordInput) {
      return;
    }

    const switchBtn = await page.$('[data-testid=switchBtn], .switch-btn');
    if (switchBtn) {
      await switchBtn.click();
    }
    await page.waitForTimeout(1200);
  }
  throw new Error(`Cannot switch to password login mode within ${timeoutMs}ms`);
}

async function waitLoginResult(page, timeoutMs) {
  try {
    await page.waitForFunction(() => !location.href.includes('/login'), {
      timeout: timeoutMs,
      polling: 500,
    });
    return true;
  } catch (_) {
    // Fall through and inspect the current page state.
  }

  if (!page.url().includes('/login')) {
    return true;
  }

  const errorText = await page.evaluate(() => {
    const selectors = [
      '.ant-message-error',
      '.ant-form-item-explain-error',
      '.ant-form-explain',
      '.error-message',
      '.ant-message-notice-content',
    ];
    const messages = [];
    for (const selector of selectors) {
      const nodes = document.querySelectorAll(selector);
      nodes.forEach((node) => {
        const text = (node.textContent || '').trim();
        if (text) messages.push(text);
      });
    }
    return messages.join(' | ');
  }).catch(() => '');

  if (errorText) {
    console.log(`Login page error: ${errorText}`);
  }
  return false;
}

async function saveDebugScreenshot(page, name) {
  try {
    await page.screenshot({ path: name, fullPage: true });
    console.log(`Saved debug screenshot: ${name}`);
  } catch (err) {
    console.log(`Failed to save debug screenshot: ${String(err)}`);
  }
}
