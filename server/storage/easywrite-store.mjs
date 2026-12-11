import {DatabaseSync} from 'node:sqlite';
import {invalid} from '../domain/task-category.mjs';

export function createEasyWriteStore(dbPath) {
  const db = new DatabaseSync(dbPath);
  db.exec(`
    PRAGMA busy_timeout = 5000;
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = FULL;
    CREATE TABLE IF NOT EXISTS trial (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      author_id TEXT,
      recognition_limit INTEGER CHECK (recognition_limit >= 0)
    ) STRICT;
    INSERT OR IGNORE INTO trial (id) VALUES (1);
    CREATE TABLE IF NOT EXISTS page_theme (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      author_id TEXT NOT NULL,
      configuration TEXT NOT NULL
    ) STRICT;
    CREATE TRIGGER IF NOT EXISTS clear_page_theme_on_rebind
    AFTER UPDATE OF author_id ON trial
    WHEN OLD.author_id IS NOT NEW.author_id
    BEGIN
      DELETE FROM page_theme WHERE id = 1;
    END;
    CREATE TABLE IF NOT EXISTS recognitions (
      user_id TEXT NOT NULL,
      request_id TEXT NOT NULL,
      PRIMARY KEY (user_id, request_id)
    ) STRICT, WITHOUT ROWID;
  `);

  const status = db.prepare(`
    SELECT author_id AS authorId, recognition_limit AS recognitionLimit,
           (SELECT configuration FROM page_theme
            WHERE id = trial.id AND author_id = trial.author_id) AS themeConfiguration,
           (SELECT COUNT(*) FROM recognitions WHERE user_id = ?) AS used
    FROM trial WHERE id = 1
  `);
  const bind = db.prepare(`
    UPDATE trial SET author_id = ?, recognition_limit = 0 WHERE author_id IS NOT ?
  `);
  const update = db.prepare('UPDATE trial SET recognition_limit = ? WHERE author_id = ?');
  const upsertTheme = db.prepare(`
    INSERT INTO page_theme (id, author_id, configuration)
    SELECT id, author_id, ? FROM trial WHERE id = 1 AND author_id = ?
    ON CONFLICT (id) DO UPDATE SET author_id = excluded.author_id, configuration = excluded.configuration
  `);
  const resetTheme = db.prepare('DELETE FROM page_theme WHERE id = 1 AND author_id = ?');
  const receipt = db.prepare('SELECT 1 FROM recognitions WHERE user_id = ? AND request_id = ?');
  const record = db.prepare('INSERT INTO recognitions (user_id, request_id) VALUES (?, ?)');

  function read(userId = null) {
    const {themeConfiguration, ...trial} = status.get(userId);
    let pageTheme = null;
    if (themeConfiguration) {
      try { pageTheme = JSON.parse(themeConfiguration); } catch { /* Keep trial access available for legacy data. */ }
    }
    return {...trial, pageTheme};
  }

  function bindAuthor(authorId) {
    bind.run(authorId, authorId);
    return read();
  }

  function saveLimit(authorId, limit) {
    if (!update.run(limit, authorId).changes) throw invalid('仅已绑定的上传者可设置 EasyWrite 试用规则', 403);
    return read(authorId);
  }

  function saveTheme(authorId, theme) {
    db.exec('BEGIN IMMEDIATE');
    try {
      if (read().authorId !== authorId) throw invalid('仅已绑定的上传者可设置页面主题', 403);
      if (theme === null) resetTheme.run(authorId);
      else upsertTheme.run(JSON.stringify(theme), authorId);
      db.exec('COMMIT');
      return theme;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  function authorize(userId, {requestId, viewerId, automatic}, hasPublicAuthor) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const trial = read(userId);
      const {recognitionLimit, used} = trial;
      let denial;
      if (trial.authorId && !hasPublicAuthor(trial.authorId)) denial = [403, '公式识别已关闭。'];
      else if (recognitionLimit === 0) denial = [403, '上传者已关闭公式识别。'];
      else if (recognitionLimit !== null) {
        if (!userId) denial = [401, '请登录账号后试用公式识别。'];
        else if (viewerId !== userId) denial = [409, '登录账号已更换，请重新点击「识别公式」。'];
        else if (automatic) denial = [409, '限次试用需手动点击「识别公式」。'];
        else if (!receipt.get(userId, requestId)) {
          if (used >= recognitionLimit) denial = [429, '当前账号的识别次数已用完。'];
          else {
            record.run(userId, requestId);
            trial.used += 1;
          }
        }
      }
      db.exec('COMMIT');
      return {trial, denial};
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  return {read, bindAuthor, saveLimit, saveTheme, authorize, close: () => db.close()};
}
