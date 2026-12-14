const router = require("express").Router();
const { Farm, IotLog, IotCommand, IotDevice } = require("../models/models");
const { verifyToken } = require("../config/config");

// true if the device is attached to a farm owned by this user
async function userOwnsDevice(userId, deviceId) {
  const device = await IotDevice.findOne({ where: { device_id: deviceId } });
  if (!device || !device.farm_id) return false;
  const farm = await Farm.findOne({
    where: { id: device.farm_id, user_id: userId },
  });
  return Boolean(farm);
}

// device posts a telemetry reading
router.post("/iot/logs", async (req, res) => {
  try {
    const { id: device_id, rea, out, con, sen, wifi, upt, frh } = req.body;

    if (!device_id) {
      return res.status(400).json({
        status: false,
        data: "device id is required",
      });
    }

    const farm = await Farm.findOne({ where: { device_id } });

    const log = await IotLog.create({
      device_id,
      farm_id: farm ? farm.id : null,
      temp: rea?.t,
      humidity: rea?.h,
      thi: rea?.thi,
      thi_status: rea?.thiStr,
      out_cooler: out?.c,
      out_fan_speed: out?.fs,
      out_humidifier: out?.hu,
      out_heater: out?.he,
      out_sprinkler: out?.s,
      con_mode: con?.m,
      sen_dht1: sen?.dht1,
      sen_dht2: sen?.dht2,
      wifi_on: wifi?.on,
      wifi_ssid: wifi?.ssid,
      wifi_ip: wifi?.ip,
      wifi_signal: wifi?.sig,
      uptime: upt,
      free_heap: frh,
    });

    // register the device the first time it reports (non-fatal)
    IotDevice.findOrCreate({
      where: { device_id },
      defaults: { farm_id: farm ? farm.id : null },
    }).catch(err => console.error("device auto-register failed", err));

    res.status(201).json({
      status: true,
      data: "Log stored successfully",
      result: log,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({
      status: false,
      data: "An error occurred while storing the device log",
    });
  }
});

// app queues a command for a device
router.post("/iot/command", verifyToken, async (req, res) => {
  try {
    const { device_id, command, payload } = req.body;

    if (!(await userOwnsDevice(req.user.id, device_id))) {
      return res.status(403).json({
        status: false,
        data: "Device not found on your farms",
      });
    }

    if (!device_id || !command) {
      return res.status(400).json({
        status: false,
        data: "device_id and command are required",
      });
    }

    const farm = await Farm.findOne({ where: { device_id } });

    const newCommand = await IotCommand.create({
      device_id,
      farm_id: farm ? farm.id : null,
      command,
      payload,
      status: "pending",
    });

    res.status(201).json({
      status: true,
      data: "Command queued for device",
      result: newCommand,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({
      status: false,
      data: "An error occurred while queuing the command",
    });
  }
});

// device polls for its next pending command
router.get("/iot/command/:device_id", async (req, res) => {
  try {
    const { device_id } = req.params;

    const command = await IotCommand.findOne({
      where: { device_id, status: "pending" },
      order: [["id", "ASC"]],
    });

    if (!command) {
      return res.status(200).json({
        status: true,
        command: null,
      });
    }

    command.status = "delivered";
    command.delivered_at = new Date();
    await command.save();

    res.status(200).json({
      status: true,
      command: {
        id: command.id,
        command: command.command,
        payload: command.payload,
      },
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({
      status: false,
      data: "An error occurred while fetching the command",
    });
  }
});

// app reads recent telemetry for a device (newest first)
router.get("/iot/logs/:device_id", verifyToken, async (req, res) => {
  try {
    const { device_id } = req.params;
    if (!(await userOwnsDevice(req.user.id, device_id))) {
      return res.status(403).json({
        status: false,
        data: "Device not found on your farms",
      });
    }
    const limit = Math.min(parseInt(req.query.limit, 10) || 50, 200);

    const logs = await IotLog.findAll({
      where: { device_id },
      order: [["id", "DESC"]],
      limit,
    });

    res.status(200).json({
      status: true,
      result: logs,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({
      status: false,
      data: "An error occurred while fetching the device logs",
    });
  }
});

// app lists registered devices with their latest reading
router.get("/iot/devices", verifyToken, async (req, res) => {
  try {
    // only devices attached to this user's farms
    const farms = await Farm.findAll({
      where: { user_id: req.user.id },
      attributes: ["id", "name"],
    });
    if (farms.length === 0) {
      return res.status(200).json({ status: true, result: [] });
    }
    const farmNames = new Map(farms.map(f => [f.id, f.name]));

    const devices = await IotDevice.findAll({
      where: { farm_id: farms.map(f => f.id) },
      order: [["createdAt", "DESC"]],
    });

    const result = await Promise.all(
      devices.map(async device => {
        const last = await IotLog.findOne({
          where: { device_id: device.device_id },
          order: [["id", "DESC"]],
        });
        return {
          ...device.toJSON(),
          farm_name: farmNames.get(device.farm_id) ?? null,
          last_seen: last?.createdAt ?? null,
          temp: last?.temp ?? null,
          humidity: last?.humidity ?? null,
          thi_status: last?.thi_status ?? null,
        };
      })
    );

    res.status(200).json({ status: true, result });
  } catch (error) {
    console.error(error);
    res.status(500).json({
      status: false,
      data: "An error occurred while fetching the devices",
    });
  }
});

// app adds a device by its ID, with a name and optional farm
router.post("/iot/devices", verifyToken, async (req, res) => {
  try {
    const device_id = String(req.body.device_id || "").trim();
    const name = req.body.name ? String(req.body.name).trim() : null;
    const farm_id = Number(req.body.farm_id) || null;

    if (!device_id || !farm_id) {
      return res.status(400).json({
        status: false,
        data: "device id and farm are required",
      });
    }

    // the farm must belong to the logged-in user
    const farm = await Farm.findOne({
      where: { id: farm_id, user_id: req.user.id },
    });
    if (!farm) {
      return res.status(403).json({
        status: false,
        data: "You can only add devices to your own farms",
      });
    }

    const existing = await IotDevice.findOne({ where: { device_id } });
    if (existing && existing.farm_id) {
      return res.status(409).json({
        status: false,
        data: "This device is already added to a farm",
      });
    }

    // an auto-registered device with no farm can be claimed
    const device = existing
      ? await existing.update({ farm_id, name })
      : await IotDevice.create({ device_id, name, farm_id });

    res.status(201).json({ status: true, result: device });
  } catch (error) {
    console.error(error);
    res.status(500).json({
      status: false,
      data: "An error occurred while adding the device",
    });
  }
});

// app removes a device from the list (readings are kept)
router.delete("/iot/devices/:device_id", verifyToken, async (req, res) => {
  try {
    const { device_id } = req.params;
    if (!(await userOwnsDevice(req.user.id, device_id))) {
      return res.status(403).json({
        status: false,
        data: "Device not found on your farms",
      });
    }

    await IotDevice.destroy({ where: { device_id } });

    res.status(200).json({ status: true, data: "Device removed" });
  } catch (error) {
    console.error(error);
    res.status(500).json({
      status: false,
      data: "An error occurred while removing the device",
    });
  }
});

module.exports = router;
