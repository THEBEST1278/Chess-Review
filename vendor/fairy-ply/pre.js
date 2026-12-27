// Ply: speaks UCI over postMessage when run as a Web Worker.
if (typeof importScripts === 'function') {
  var plyQueue = [];
  Module['print'] = function (line) { postMessage(line); };
  Module['printErr'] = function (line) { console.warn(line); };
  Module['onRuntimeInitialized'] = function () {
    // main() has to finish before the first command
    setTimeout(function () {
      var run = Module['cwrap']('uci_command', null, ['string']);
      onmessage = function (e) { run(e.data); };
      plyQueue.forEach(run);
    }, 0);
  };
  onmessage = function (e) { plyQueue.push(e.data); };
}
