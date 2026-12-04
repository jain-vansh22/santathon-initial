"""A small U-Net used by the dependency-free synthetic smoke workflow."""

import torch
from torch import nn


class ConvBlock(nn.Module):
    def __init__(self, source: int, target: int):
        super().__init__()
        self.layers = nn.Sequential(
            nn.Conv2d(source, target, 3, padding=1, bias=False),
            nn.BatchNorm2d(target), nn.ReLU(inplace=True),
            nn.Conv2d(target, target, 3, padding=1, bias=False),
            nn.BatchNorm2d(target), nn.ReLU(inplace=True),
        )

    def forward(self, value):
        return self.layers(value)


class UNet(nn.Module):
    """U-Net encoder/decoder with skip connections and configurable channels."""

    def __init__(self, in_channels: int, num_classes: int, width: int = 16):
        super().__init__()
        self.enc1 = ConvBlock(in_channels, width)
        self.enc2 = ConvBlock(width, width * 2)
        self.enc3 = ConvBlock(width * 2, width * 4)
        self.pool = nn.MaxPool2d(2)
        self.up2 = nn.ConvTranspose2d(width * 4, width * 2, 2, stride=2)
        self.dec2 = ConvBlock(width * 4, width * 2)
        self.up1 = nn.ConvTranspose2d(width * 2, width, 2, stride=2)
        self.dec1 = ConvBlock(width * 2, width)
        self.head = nn.Conv2d(width, num_classes, 1)

    def forward(self, value):
        first = self.enc1(value)
        second = self.enc2(self.pool(first))
        center = self.enc3(self.pool(second))
        decoded = self.dec2(torch.cat((self.up2(center), second), dim=1))
        decoded = self.dec1(torch.cat((self.up1(decoded), first), dim=1))
        return self.head(decoded)


def flood_unet(config, *, initialize_encoder=False):
    """Restoring a checkpoint always constructs an uninitialized encoder."""
    import segmentation_models_pytorch as smp

    return smp.Unet(encoder_name=config["encoder"],
                    encoder_weights=config["encoder_weights"] if initialize_encoder else None,
                    in_channels=len(config["bands"]), classes=1, activation=None)
