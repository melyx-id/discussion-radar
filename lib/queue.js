'use strict';
const { Queue, Worker } = require('bullmq');
require('dotenv').config();

const connection = { host: '127.0.0.1', port: 6379 };

const crawlQueue = new Queue('radar-crawl', { connection });
const summarizeQueue = new Queue('radar-summarize', { connection });

module.exports = { crawlQueue, summarizeQueue, connection };
