/**
 * @file test/offline-guard.js
 * @module test/offline-guard
 * @purpose The guard of the tests: no test may reach the network.
 *
 *   The tests of the house run without a key and without a network, and a test that
 *   reaches out is a test that fails on a machine without a route. So the guard
 *   closes the sockets of Node.js before the tests run: a connection to anything
 *   but the loopback of the machine throws.
 *
 * @depends node:net, node:http, node:https, node:dns
 */
import net from 'node:net';
import http from 'node:http';
import https from 'node:https';
import dns from 'node:dns';

const LOOPBACK = new Set(['127.0.0.1', '::1', 'localhost', '0.0.0.0']);

/**
 * Whether a host is the loopback of the machine.
 * @param {string} host
 * @returns {boolean}
 */
function isLoopback(host) {
    return LOOPBACK.has(String(host ?? '').toLowerCase());
}

/**
 * Refuse a connection that leaves the machine.
 * @param {object} options
 * @param {Error} error
 */
function refuse(options, error) {
    const host = options?.host ?? options?.hostname ?? 'the network';
    if (isLoopback(host)) throw error;
    const refusal = new Error(`The test tried to reach ${host}: the tests of the house do not go to the network.`);
    refusal.code = 'EHOSTUNREACH';
    throw refusal;
}

const originalConnect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function connect(...args) {
    const options = typeof args[0] === 'object' && args[0] !== null ? args[0] : { host: args[0], port: args[1] };
    if (!isLoopback(options?.host ?? options?.path)) {
        refuse(options, new Error('The test tried to open a socket outside the loopback.'));
    }
    return originalConnect.apply(this, args);
};

const originalRequest = http.request;
http.request = function request(...args) {
    const options = typeof args[0] === 'object' && args[0] !== null ? args[0] : { host: args[1] };
    if (!isLoopback(options?.host ?? options?.hostname)) {
        refuse(options, new Error('The test tried to make an HTTP request outside the loopback.'));
    }
    return originalRequest.apply(this, args);
};

const originalHttpsRequest = https.request;
https.request = function request(...args) {
    const options = typeof args[0] === 'object' && args[0] !== null ? args[0] : { host: args[1] };
    if (!isLoopback(options?.host ?? options?.hostname)) {
        refuse(options, new Error('The test tried to make an HTTPS request outside the loopback.'));
    }
    return originalHttpsRequest.apply(this, args);
};

const originalLookup = dns.lookup;
dns.lookup = function lookup(hostname, ...rest) {
    if (!isLoopback(hostname)) {
        const error = new Error(`The test tried to resolve ${hostname}: the tests of the house do not go to the network.`);
        error.code = 'EHOSTUNREACH';
        throw error;
    }
    return originalLookup.call(this, hostname, ...rest);
};
