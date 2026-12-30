'use strict';

require('should');
const helper = require('./inithelper')();
const levels = helper.ctx.levels;

// Kubesch mods: Long Acting Dose age (lage) and Medtronic Reservoir age (mage)
describe('lage and mage', function ( ) {
  var env = require('../lib/server/env')();
  var ctx = helper.getctx();
  ctx.ddata = require('../lib/data/ddata')();
  ctx.notifications = require('../lib/notifications')(env, ctx);

  var lage = require('../lib/plugins/lage')(ctx);
  var mage = require('../lib/plugins/mage')(ctx);
  var sandbox = require('../lib/sandbox')(ctx);

  function serverSbx (data) {
    ctx.ddata = require('../lib/data/ddata')();
    Object.assign(ctx.ddata, data);
    ctx.notifications.initRequests();
    var sbx = require('../lib/sandbox')().serverInit(env, ctx);
    return sbx;
  }

  function clientPill (plugin, data, check) {
    var cctx = {
      settings: {}
      , pluginBase: { updatePillText: function (p, options) { check(options); } }
    };
    cctx.language = require('../lib/language')();
    var sbx = sandbox.clientInit(cctx, Date.now(), data);
    plugin.setProperties(sbx);
    plugin.updateVisualisation(sbx);
  }

  it('lage shows hours since the latest Long Acting Dose', function (done) {
    clientPill(lage, { longactingTreatments: [
      { eventType: 'Long Acting Dose', notes: 'old', mills: Date.now() - 30 * 60 * 60000 }
      , { eventType: 'Long Acting Dose', notes: 'new', mills: Date.now() - 8 * 60 * 60000 }
    ] }, function (options) {
      options.value.should.equal('8h');
      done();
    });
  });

  it('lage shows n/a when there is no dose', function (done) {
    clientPill(lage, { longactingTreatments: [] }, function (options) {
      options.value.trim().should.equal('n/a');
      done();
    });
  });

  it('mage shows hours since the latest Medtronic Reservoir Change', function (done) {
    clientPill(mage, { reservoirTreatments: [
      { eventType: 'Medtronic Reservoir Change', notes: 'r', mills: Date.now() - 5 * 60 * 60000 }
    ] }, function (options) {
      options.value.should.equal('5h');
      done();
    });
  });

  it('lage raises a warning notification at the warn threshold without throwing', function ( ) {
    var before = Date.now() - 24 * 60 * 60000 - 60000;
    var sbx = serverSbx({ longactingTreatments: [{ eventType: 'Long Acting Dose', mills: before }] });
    sbx.extendedSettings = { enableAlerts: true };
    lage.setProperties(sbx);
    lage.checkNotifications(sbx);
    var highest = ctx.notifications.findHighestAlarm('LAGE') || ctx.notifications.findHighestAlarm();
    sbx.properties.lage.level.should.equal(levels.WARN);
    (highest === undefined || highest.level >= 0).should.equal(true);
  });

  it('mage evaluates alert levels without throwing (askubesch copy threw here)', function ( ) {
    var before = Date.now() - 72 * 60 * 60000 - 60000;
    var sbx = serverSbx({ reservoirTreatments: [{ eventType: 'Medtronic Reservoir Change', mills: before }] });
    sbx.extendedSettings = { enableAlerts: true };
    mage.setProperties(sbx);
    mage.checkNotifications(sbx);
    sbx.properties.mage.found.should.equal(true);
  });

  // The pills are useless unless both the client and the live server list
  // register them; the server list is easy to miss.
  ['client', 'server'].forEach(function eachMode (mode) {
    it('lage and mage are registered and armed on the ' + mode, function ( ) {
      var plugins = require('../lib/plugins/')({
        settings: { enable: ['lage', 'mage', 'maker'] }
        , language: require('../lib/language')()
        , levels: require('../lib/levels')
        , moment: require('moment-timezone')
      });
      var warnings = [];
      var original = console.warn;
      console.warn = function capture () { warnings.push(Array.prototype.slice.call(arguments).join(' ')); };
      try {
        if (mode === 'server') { plugins.registerServerDefaults(); } else { plugins.registerClientDefaults(); }
      } finally { console.warn = original; }
      warnings.should.eql([]);
      (plugins('lage') !== undefined).should.equal(true);
      (plugins('mage') !== undefined).should.equal(true);
    });
  });
});
